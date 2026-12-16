"""Generate the standalone Kaggle notebook from the app's LightGBM trainer."""

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
trainer = (ROOT / "tools/train_model.py").read_text(encoding="utf-8")
shared = trainer[trainer.index("CSV_MEMBER ="):trainer.index("\ndef main():")].strip()
audit = (ROOT / "tools/evaluate_photo_calibration.py").read_text(encoding="utf-8")
audit_shared = audit[audit.index("PREFIX ="):audit.index('\nif __name__ == "__main__":')].strip()


def code(source):
    return {"cell_type": "code", "metadata": {}, "source": source.strip().splitlines(keepends=True),
            "outputs": [], "execution_count": None}


def markdown(source):
    return {"cell_type": "markdown", "metadata": {}, "source": source.strip().splitlines(keepends=True)}


cells = [
    markdown("""
# FurGood Micro-Sponsor | Adoption-risk model

This notebook reproduces the browser adoption models, the care-score calibration, and the offline photo experiment. The target is whether a listing remains unadopted at day 30 after publication (historical `AdoptionSpeed >= 3`). The app opens a 30-day care plan for significant injury, a shelter stay of at least 30 days, or a calibrated tabular risk of at least 65%. [Open the public Judge Dashboard](https://furgood-ledger-review.kh-ng-gian-l-7462.chatgpt.site/#dashboard).

**Kaggle setup.** Add the AI Fur Good competition data as a notebook input and run all cells on CPU. The notebook also accepts the original [PetFinder.my Adoption Prediction competition data](https://www.kaggle.com/competitions/petfinder-adoption-prediction/data). Locally, set `FURGOOD_DATA` to the supplied ZIP or the original labeled CSV. The full model and calibration run by default. To repeat the optional photo experiment on Kaggle, set `FURGOOD_RUN_PHOTO_AUDIT` to `1` before running the last cell. The photo experiment runs automatically when using the local ZIP. No cell needs Internet or credentials.
"""),
    code("""
import csv
import io
import json
import os
import re
import unicodedata
from collections import Counter
from contextlib import ExitStack
from pathlib import Path
from zipfile import ZipFile

os.environ["OPENBLAS_NUM_THREADS"] = "1"

import lightgbm as lgb
import numpy as np
from scipy.stats import rankdata
from scipy.sparse import csr_matrix
from scipy.sparse.linalg import svds
from scipy.optimize import minimize
from scipy.special import expit, logit
from PIL import Image, ImageOps

print(f"LightGBM {lgb.__version__} · NumPy {np.__version__}")
"""),
    code(shared),
    code("""
configured = os.environ.get("FURGOOD_DATA")
if configured:
    data_path = Path(configured)
else:
    input_root = Path("/kaggle/input")
    mount_roots = (input_root / "competitions", input_root)
    candidates = [mount / "petfinder-ai-fur-good" / CSV_MEMBER for mount in mount_roots]
    candidates.extend(mount / CSV_MEMBER for mount in mount_roots)
    for path in candidates:
        if not path.is_file():
            continue
        with path.open(encoding="utf-8-sig", newline="") as file:
            fields = set(next(csv.reader(file), []))
        if {"AdoptionSpeed", "RescuerID", "Health"}.issubset(fields):
            data_path = path
            break
    else:
        raise FileNotFoundError("Attach the AI Fur Good competition data or set FURGOOD_DATA.")

features, outcomes, rescuers, descriptions = read_examples(data_path)
print(f"Eligible listings: {len(outcomes):,}; unique rescue groups: {len(np.unique(rescuers)):,}")
print(f"Overall positive-label fraction: {outcomes.mean():.1%}")
for species, name in [(1, "Dog"), (2, "Cat")]:
    mask = features[:, 1] == species
    print(f"{name}: {mask.sum():,}, unadopted at day 30: {outcomes[mask].mean():.1%}")
"""),
    markdown("""
## Validation

Rescuer identifiers define disjoint training, tuning and final evaluation groups. The four-input LightGBM baseline uses age, species, vaccination and health. We compare it with an 11-field tabular expansion and a text-aware blend. The blend uses tabular LightGBM, LightGBM with 16 truncated SVD coordinates, and a sparse regularized lexical classifier over TF-IDF unigrams and bigrams. Vocabulary, IDF, SVD and lexical coefficients are fitted on training data only for each fit, with blend weights and tree settings selected on the rescue-group tuning split. The same held-out rescue groups are used across versions and have been inspected during iteration. They are separate from fitting, with future temporal validation still needed.
"""),
    code("""
artifact, holdout, scores, models, matrix, lexical_predictions = run_experiment(features, outcomes, rescuers, descriptions)
baseline_predictions, tabular_predictions, predictions = scores
model, tabular = models
test_labels = outcomes[holdout]
prevalence_baseline = float(outcomes[~holdout].mean())
print(f"Constant prevalence · ROC AUC 0.5000 · Brier {np.mean((test_labels - prevalence_baseline) ** 2):.4f}")
print("Blend weights (tabular, SVD trees, lexical):", artifact["blend"])
print(json.dumps(artifact["evaluation"], indent=2))
"""),
    markdown("""
## Error and missing-data analysis

The fixed threshold below is for diagnosis only. False positives are listings the model flags as higher risk despite adoption by day 30. False negatives are listings below that threshold that remained unadopted. Slice estimates are descriptive, with greater uncertainty for smaller groups. These historical listing signals can reflect earlier placement practices and may shift over time. Shelter duration is outside the historical inputs and is used by the product only for care suggestions.
"""),
    code("""
test_features = matrix[holdout]
short_description = test_features[:, len(ALL_FEATURES)-1] < 80
print(f"{'Slice':<18} {'n':>6} {'ROC AUC':>9} {'Brier':>8} {'False +':>8} {'False -':>8}")
for label, mask in [
    ("All", np.ones(len(test_labels), dtype=bool)),
    ("Dogs", test_features[:, 1] == 1),
    ("Cats", test_features[:, 1] == 2),
    ("Under 12 months", test_features[:, 0] < 12),
    ("12+ months", test_features[:, 0] >= 12),
    ("Short description", short_description),
    ("Young cats, >=3 photos, short text", (test_features[:, 1] == 2) & (test_features[:, 0] < 12) & (test_features[:, 11] >= 3) & short_description),
]:
    truth, scores = test_labels[mask], predictions[mask]
    high = scores >= 0.5
    slice_auc = f"{auc(truth, scores):.4f}" if np.unique(truth).size == 2 else "n/a"
    print(f"{label:<18} {len(truth):>6} {slice_auc:>9} {np.mean((truth - scores) ** 2):>8.4f} "
          f"{np.sum(high & ~truth):>8} {np.sum(~high & truth):>8}")

partial = test_features.astype(float)
partial[:, 4:len(ALL_FEATURES)-1:2] = np.nan
tab_weight, svd_weight, word_weight = artifact["blend"]
partial_predictions = (tab_weight * tabular.predict(partial[:, :len(ALL_FEATURES)])
                       + svd_weight * model.predict(partial) + word_weight * lexical_predictions)
print(f"Illustrative partial-field ROC AUC: {auc(test_labels, partial_predictions):.4f}")
"""),
    markdown("""
## Uncertainty across held-out rescuers

Resample whole rescuers with replacement on the held-out cohort. The paired comparison uses the same draw for the tabular and text models and preserves dependencies within each group. Report percentile intervals over 1,000 draws. These intervals describe uncertainty conditional on this historical cohort and the fitted models.
"""),
    code("""
heldout_rescuers = rescuers[holdout]
rescue_blocks = [np.flatnonzero(heldout_rescuers == group) for group in np.unique(heldout_rescuers)]
rng = np.random.default_rng(165)
draws = []
for _ in range(1000):
    indices = np.concatenate([rescue_blocks[i] for i in rng.integers(len(rescue_blocks), size=len(rescue_blocks))])
    truth = test_labels[indices]
    if np.unique(truth).size < 2:
        continue
    p_tab, p_text = tabular_predictions[indices], predictions[indices]
    tab_auc, text_auc = auc(truth, p_tab), auc(truth, p_text)
    draws.append((tab_auc, text_auc, text_auc - tab_auc,
                  np.mean((truth - p_text) ** 2 - (truth - p_tab) ** 2)))
names = ("tabular_auc", "text_auc", "text_minus_tabular_auc", "text_minus_tabular_brier")
intervals = np.percentile(draws, [2.5, 97.5], axis=0).T
uncertainty = {"rescuers": len(rescue_blocks), "draws": len(draws),
               "intervals95": dict(zip(names, intervals.round(4).tolist()))}
print(json.dumps(uncertainty, indent=2))
Path("validation-uncertainty.json").write_text(json.dumps(uncertainty, indent=2) + "\\n", encoding="utf-8")
"""),
    markdown("""
## Export and browser compatibility

The website evaluates the tree JSON, TF-IDF projection and sparse lexical weights entirely in JavaScript. The following independent traversal checks exported tree thresholds, leaf values and missing branches against LightGBM. The repository training command additionally runs the production JavaScript tokenizer and blend on the same held-out descriptions and masked-field fixtures. The notebook exports weights, vocabulary and aggregate metrics. It does not export raw descriptions.
"""),
    code("""
def evaluate_export(trees, row):
    score = 0.0
    for tree in trees:
        node = 0
        while node >= 0:
            value = row[tree["features"][node]]
            if not np.isfinite(value):
                node = tree["missing"][node]
            else:
                branch = "left" if value <= tree["thresholds"][node] else "right"
                node = tree[branch][node]
        score += tree["leaves"][~node]
    return 1 / (1 + np.exp(-score))

for trees, rows, expected in [
    (artifact["baselineTrees"], test_features[:, :4], baseline_predictions),
    (artifact["tabularTrees"], test_features[:, :len(ALL_FEATURES)], tabular_predictions),
]:
    actual = [evaluate_export(trees, row) for row in rows]
    np.testing.assert_allclose(actual, expected, rtol=0, atol=1e-12)

for rows, words, expected in [
    (test_features, lexical_predictions, predictions),
    (partial[:100], lexical_predictions[:100], partial_predictions[:100]),
]:
    actual = [
        tab_weight * evaluate_export(artifact["tabularTrees"], row)
        + svd_weight * evaluate_export(artifact["trees"], row)
        + word_weight * word
        for row, word in zip(rows, words)
    ]
    np.testing.assert_allclose(actual, expected, rtol=0, atol=1e-12)

result_path = Path("model.json")
result_path.write_text(json.dumps(artifact, separators=(",", ":")) + "\\n", encoding="utf-8")
print(f"Verified {3 * len(test_features) + 100:,} predictions; exported {result_path.stat().st_size:,} bytes.")
"""),
    markdown("""
## Care-score calibration and photo experiment

Fit Platt scaling on development predictions produced out of fold by rescue group, then evaluate the calibrated scores once against the same held-out rescue groups. The browser uses the calibrated tabular score for the care threshold while keeping the text model as a separate adoption estimate. The image experiment compares trees with and without features derived from the first official photo and its metadata using the same split and tree settings. The visual features stayed out of the deployed score.
"""),
    code(audit_shared),
    code("""
run_photos = os.environ.get("FURGOOD_RUN_PHOTO_AUDIT", "1" if configured else "0") == "1"
audit_result = run_photo_calibration(data_path, artifact, include_photos=run_photos)
print(json.dumps(audit_result, indent=2))
calibration = audit_result["calibration"]
Path("care-calibration.json").write_text(
    json.dumps({key: calibration[key] for key in ("slope", "intercept")}, indent=2) + "\\n", encoding="utf-8"
)
"""),
]

notebook = {
    "cells": cells,
    "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}},
    "nbformat": 4,
    "nbformat_minor": 4,
}
destination = ROOT / "submission/furgood-adoption-model.ipynb"
destination.parent.mkdir(exist_ok=True)
destination.write_text(json.dumps(notebook, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
