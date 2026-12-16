"""Audit calibrated adoption risk and image features on the established grouped holdout."""

import argparse
import io
import json
from pathlib import Path
from zipfile import ZipFile

import lightgbm as lgb
import numpy as np
from PIL import Image, ImageOps
from scipy.optimize import minimize
from scipy.special import expit, logit

from train_model import ALL_FEATURES, ROOT, auc, augment_optional_fields, read_examples


PHOTO_FEATURES = (
    "Luminance", "Contrast", "ClippedDark", "ClippedBright", "EdgeStrength", "AspectRatio",
    "CropConfidence", "AnimalLabelConfidence",
)
PREFIX = "petfinder-adoption-prediction/"


def photo_inputs(read, pet_id):
    image = np.full(6, np.nan)
    meta = np.full(2, np.nan)
    image_path = f"{PREFIX}train_images/{pet_id}-1.jpg"
    image_bytes = read(image_path)
    if image_bytes is not None:
        try:
            with Image.open(io.BytesIO(image_bytes)) as photo:
                photo = ImageOps.exif_transpose(photo)
                ratio = photo.width / photo.height
                gray = np.asarray(photo.convert("L").resize((32, 32), Image.Resampling.BOX), dtype=float) / 255
                edges = (np.abs(np.diff(gray, axis=0)).mean() + np.abs(np.diff(gray, axis=1)).mean()) / 2
                image = [gray.mean(), gray.std(), (gray < .12).mean(), (gray > .92).mean(), edges, ratio]
        except (OSError, ValueError):
            pass
    meta_path = f"{PREFIX}train_metadata/{pet_id}-1.json"
    meta_bytes = read(meta_path)
    if meta_bytes is not None:
        data = json.loads(meta_bytes)
        crops = data.get("cropHintsAnnotation", {}).get("cropHints", [])
        meta[0] = max((hint.get("confidence", 0) for hint in crops), default=np.nan)
        meta[1] = max((item["score"] for item in data.get("labelAnnotations", [])
                       if item.get("description", "").lower() in {"dog", "cat", "kitten", "puppy", "canidae", "felidae"}), default=0)
    return [*image, *meta]


def tree_predictions(trees, matrix):
    scores = np.zeros(len(matrix))
    for tree in trees:
        for i, row in enumerate(matrix):
            node = 0
            while node >= 0:
                value = row[tree["features"][node]]
                if np.isnan(value):
                    node = tree["missing"][node]
                else:
                    node = tree["left" if value <= tree["thresholds"][node] else "right"][node]
            scores[i] += tree["leaves"][~node]
    return expit(scores)


def fit_platt(labels, predictions):
    x = logit(np.clip(predictions, 1e-12, 1 - 1e-12))

    def loss(parameters):
        slope, intercept = parameters
        score = slope * x + intercept
        return float(np.mean(np.logaddexp(0, score) - labels * score))

    result = minimize(loss, [1.0, 0.0], bounds=[(0.1, 5), (-4, 4)])
    if not result.success:
        raise RuntimeError(result.message)
    return result.x.tolist()


def metrics(labels, predictions):
    scores = np.clip(predictions, 1e-12, 1 - 1e-12)
    return {
        "n": len(labels), "auc": round(auc(labels, scores), 4),
        "brier": round(float(np.mean((scores - labels) ** 2)), 4),
        "logLoss": round(float(-np.mean(np.where(labels, np.log(scores), np.log1p(-scores)))), 4),
    }


def run_photo_calibration(path, artifact, *, include_photos=True):
    features, labels, rescuers, _, pet_ids = read_examples(path, with_pet_ids=True)
    groups = np.random.default_rng(42).permutation(np.unique(rescuers))
    holdout = np.isin(rescuers, groups[:len(groups) // 5])
    development_groups = groups[len(groups) // 5:]
    train = ~holdout
    trees = artifact["tabularTrees"]
    rounds = len(trees)
    params = {"objective": "binary", "learning_rate": .045, "num_leaves": max(len(tree["leaves"]) for tree in trees),
              "min_data_in_leaf": artifact.get("tabularMinLeaf", 60), "feature_fraction": .9, "lambda_l2": 2,
              "seed": 42, "num_threads": 2, "deterministic": True, "force_col_wise": True, "verbosity": -1}
    oof = np.zeros(len(labels))
    for fold_groups in np.array_split(development_groups, 4):
        fold = np.isin(rescuers, fold_groups)
        fit = train & ~fold
        fold_model = lgb.train(params, augment_optional_fields(features[fit], labels[fit], ALL_FEATURES), num_boost_round=rounds)
        oof[fold] = fold_model.predict(features[fold])
    slope, intercept = fit_platt(labels[train], oof[train])

    scores = tree_predictions(trees, features[holdout])
    calibrated = expit(slope * logit(scores) + intercept)
    y = labels[holdout]
    assert round(auc(y, scores), 4) == artifact["evaluation"]["tabularRocAuc"]
    calibration = {"slope": slope, "intercept": intercept, "raw": metrics(y, scores), "calibrated": metrics(y, calibrated)}
    if not include_photos:
        return {"calibration": calibration, "photos": {"status": "Optional photo audit disabled for this run."}}
    if path.suffix.lower() == ".zip":
        with ZipFile(path) as archive:
            names = set(archive.namelist())
            photos = np.asarray([photo_inputs(lambda name: archive.read(name) if name in names else None, pet_id)
                                 for pet_id in pet_ids])
    else:
        photo_root = next((root for root in (path.parent, path.parent.parent)
                           if (root / "train_images").is_dir()), path.parent.parent)

        def read_extracted(name):
            candidate = photo_root / name.removeprefix(PREFIX)
            return candidate.read_bytes() if candidate.is_file() else None

        photos = np.asarray([photo_inputs(read_extracted, pet_id) for pet_id in pet_ids])
    if not np.isfinite(photos).any():
        return {"calibration": calibration, "photos": {"status": "Image and metadata directories were not attached."}}
    matrix = np.column_stack([features, photos])
    baseline = lgb.train(params, lgb.Dataset(features[train], label=labels[train]), num_boost_round=rounds)
    visual = lgb.train(params, lgb.Dataset(matrix[train], label=labels[train]), num_boost_round=rounds)
    p = baseline.predict(features[holdout])
    q = visual.predict(matrix[holdout])
    held = features[holdout]
    subgroup = (held[:, 1] == 2) & (held[:, 0] < 12) & (held[:, 11] >= 3) & (held[:, -1] < 80)
    return {
        "calibration": calibration,
        "photos": {"listingsWithImage": int(np.isfinite(photos[:, 0]).sum()),
                   "listingsWithMetadata": int(np.isfinite(photos[:, 7]).sum()),
                   "baseline": metrics(y, p), "withImageFeatures": metrics(y, q),
                   "shortDescriptionKittensBaseline": metrics(y[subgroup], p[subgroup]),
                   "shortDescriptionKittensVisual": metrics(y[subgroup], q[subgroup])},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--write-calibration", action="store_true")
    args = parser.parse_args()
    artifact = json.loads((ROOT / "src/model.json").read_text(encoding="utf-8"))
    output = run_photo_calibration(args.archive, artifact)
    if args.write_calibration:
        result = output["calibration"]
        if result["calibrated"]["brier"] > result["raw"]["brier"]:
            raise RuntimeError("Calibration increased holdout Brier score")
        path = ROOT / "src/care-calibration.json"
        path.write_text(json.dumps({k: result[k] for k in ("slope", "intercept")}, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(output, indent=2))
