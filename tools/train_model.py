"""Train the browser model from the labeled PetFinder.my CSV in the supplied ZIP."""

import argparse
import csv
import io
import json
import subprocess
from contextlib import ExitStack
from pathlib import Path
from zipfile import ZipFile

import lightgbm as lgb
import numpy as np
from scipy.stats import rankdata


ROOT = Path(__file__).resolve().parents[1]
CSV_MEMBER = "petfinder-adoption-prediction/train/train.csv"
FEATURES = ("Age", "Type", "Vaccinated", "Health")
LISTING_FIELDS = (
    ("Gender", "gender"), ("MaturitySize", "maturity"), ("FurLength", "fur"),
    ("Dewormed", "dewormed"), ("Sterilized", "sterilized"), ("Quantity", "quantity"),
    ("Fee", "fee"), ("PhotoAmt", "photos"), ("VideoAmt", "videos"),
    ("MixedBreed", "mixedBreed"), ("DescriptionLength", "descriptionLength"),
)
ALL_FEATURES = FEATURES + tuple(column for column, _ in LISTING_FIELDS)


def read_examples(path):
    features, outcomes, rescuers = [], [], []
    with ExitStack() as stack:
        if path.suffix.lower() == ".zip":
            archive = stack.enter_context(ZipFile(path))
            raw = stack.enter_context(archive.open(CSV_MEMBER))
            table = stack.enter_context(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))
        else:
            table = stack.enter_context(path.open(encoding="utf-8-sig", newline=""))
        for row in csv.DictReader(table):
            age, species, vaccination, health = (int(row[key]) for key in FEATURES)
            speed = int(row["AdoptionSpeed"])
            # Keep only rows expressible by the browser intake form.
            if not (0 <= age <= 360 and species in (1, 2) and vaccination in (1, 2, 3)
                    and health in (1, 2, 3) and 0 <= speed <= 4):
                continue
            fields = [float(row[column] or "nan") for column, _ in LISTING_FIELDS[:-2]]
            mixed = int(row["Breed1"]) == 307 or int(row["Breed2"]) > 0
            features.append((age, species, vaccination, health, *fields, int(mixed), len(row["Description"].strip())))
            outcomes.append(speed >= 3)
            rescuers.append(row["RescuerID"])
    return np.asarray(features), np.asarray(outcomes), np.asarray(rescuers)


def export_tree(root):
    tree = {key: [] for key in ("features", "thresholds", "left", "right", "missing", "leaves")}

    def visit(node):
        if "leaf_value" in node:
            index = len(tree["leaves"])
            tree["leaves"].append(node["leaf_value"])
            return ~index
        assert node["decision_type"] == "<="
        index = len(tree["features"])
        tree["features"].append(node["split_feature"])
        tree["thresholds"].append(node["threshold"])
        tree["left"].append(None)
        tree["right"].append(None)
        tree["missing"].append(None)
        tree["left"][index] = visit(node["left_child"])
        tree["right"][index] = visit(node["right_child"])
        missing_left = 0 <= node["threshold"] if node["missing_type"] == "None" else node["default_left"]
        tree["missing"][index] = tree["left" if missing_left else "right"][index]
        return index

    assert visit(root) == 0
    return tree


def browser_input(row, include_listing):
    age, species, vaccination, health = map(int, row[:4])
    inputs = {"age": age, "kind": {1: "Dog", 2: "Cat"}[species],
              "vaccination": {1: 2, 2: 0, 3: 1}[vaccination], "injury": health - 1, "stay": 0}
    if include_listing:
        inputs.update({key: float(value) for (_, key), value in zip(LISTING_FIELDS, row[4:]) if np.isfinite(value)})
    return inputs


def auc(labels, predictions):
    positives = int(labels.sum())
    return float((rankdata(predictions)[labels].sum() - positives * (positives + 1) / 2)
                 / (positives * (len(labels) - positives)))


def augment_optional_fields(features, labels):
    rng = np.random.default_rng(77)
    indices = rng.choice(len(features), len(features) // 4, replace=False)
    partial = features[indices].astype(float)
    mask = rng.random(partial[:, 4:].shape) < rng.uniform(0.15, 0.95, (len(partial), 1))
    partial[:, 4:][mask] = np.nan
    return lgb.Dataset(np.vstack([features, partial]), label=np.concatenate([labels, labels[indices]]),
                       feature_name=list(ALL_FEATURES))


def run_experiment(features, outcomes, rescuers):
    rng = np.random.default_rng(42)
    groups = rng.permutation(np.unique(rescuers))
    holdout = np.isin(rescuers, groups[: max(1, len(groups) // 5)])
    train = ~holdout
    baseline_parameters = {
            "objective": "binary",
            "learning_rate": 0.08,
            "num_leaves": 12,
            "min_data_in_leaf": 60,
            "seed": 42,
            "num_threads": 2,
            "deterministic": True,
            "force_col_wise": True,
            "verbosity": -1,
    }
    baseline = lgb.train(
        baseline_parameters,
        lgb.Dataset(features[train, :4], label=outcomes[train], feature_name=list(FEATURES)),
        num_boost_round=45,
    )

    validation_groups = groups[len(groups) // 5: 2 * len(groups) // 5]
    validation = train & np.isin(rescuers, validation_groups)
    tune_train = train & ~validation
    partitions = (set(rescuers[tune_train]), set(rescuers[validation]), set(rescuers[holdout]))
    assert not any(a & b for i, a in enumerate(partitions) for b in partitions[i + 1:])
    best = (-1, None, None)
    for leaves, min_leaf in ((12, 60), (24, 50), (32, 80)):
        validation_data = lgb.Dataset(features[validation], label=outcomes[validation], feature_name=list(ALL_FEATURES))
        parameters = {**baseline_parameters, "metric": "auc", "learning_rate": 0.045,
                      "num_leaves": leaves, "min_data_in_leaf": min_leaf,
                      "feature_fraction": 0.9, "lambda_l2": 2}
        candidate = lgb.train(
            parameters, augment_optional_fields(features[tune_train], outcomes[tune_train]),
            num_boost_round=400, valid_sets=[validation_data], callbacks=[lgb.early_stopping(35, verbose=False)],
        )
        score = candidate.best_score["valid_0"]["auc"]
        if score > best[0]:
            best = score, parameters, candidate.best_iteration
    _, parameters, rounds = best
    model = lgb.train(parameters, augment_optional_fields(features[train], outcomes[train]), num_boost_round=rounds)

    test_features, test_labels = features[holdout], outcomes[holdout]
    predictions = model.predict(test_features)
    baseline_predictions = baseline.predict(test_features[:, :4])
    report = {
        "trainingListings": int(train.sum()),
        "holdoutListings": int(holdout.sum()),
        "holdoutRocAuc": round(auc(test_labels, predictions), 4),
        "baselineRocAuc": round(auc(test_labels, baseline_predictions), 4),
        "holdoutBrier": round(float(np.mean((predictions - test_labels) ** 2)), 4),
        "baselineBrier": round(float(np.mean((baseline_predictions - test_labels) ** 2)), 4),
    }
    artifact = {
        "library": f"LightGBM {lgb.__version__}",
        "source": CSV_MEMBER,
        "target": "AdoptionSpeed >= 3",
        "features": ALL_FEATURES,
        "listingKeys": [key for _, key in LISTING_FIELDS],
        "evaluation": report,
        "trees": [export_tree(info["tree_structure"]) for info in model.dump_model()["tree_info"]],
        "baselineTrees": [export_tree(info["tree_structure"]) for info in baseline.dump_model()["tree_info"]],
    }
    return artifact, model, baseline, holdout, predictions, baseline_predictions


def parity_cases(features, holdout, model, predictions, baseline_predictions):
    test_features = features[holdout]
    partial = test_features[:100].astype(float)
    partial[:, 4::2] = np.nan
    sets = [(test_features, predictions, True), (test_features, baseline_predictions, False),
            (partial, model.predict(partial), True)]
    return {
        "inputs": [browser_input(row, listing) for rows, _, listing in sets for row in rows],
        "expected": [float(value) for _, values, _ in sets for value in values],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data_path", type=Path, help="Supplied ZIP or the original labeled train.csv")
    args = parser.parse_args()
    features, outcomes, rescuers = read_examples(args.data_path)
    artifact, model, _, holdout, predictions, baseline_predictions = run_experiment(features, outcomes, rescuers)
    (ROOT / "src/model.json").write_text(json.dumps(artifact, separators=(",", ":")) + "\n", encoding="utf-8")
    payload = parity_cases(features, holdout, model, predictions, baseline_predictions)
    subprocess.run(["node", "tools/precompute.mjs"], input=json.dumps(payload), text=True, cwd=ROOT, check=True)
    print(json.dumps(artifact["evaluation"], indent=2))


if __name__ == "__main__":
    main()
