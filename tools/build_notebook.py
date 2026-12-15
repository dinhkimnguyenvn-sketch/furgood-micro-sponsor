"""Generate the standalone Kaggle notebook from the app's LightGBM trainer."""

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
trainer = (ROOT / "tools/train_model.py").read_text(encoding="utf-8")
shared = trainer[trainer.index("CSV_MEMBER ="):trainer.index("\ndef main():")].strip()


def code(source):
    return {"cell_type": "code", "metadata": {}, "source": source.strip().splitlines(keepends=True),
            "outputs": [], "execution_count": None}


def markdown(source):
    return {"cell_type": "markdown", "metadata": {}, "source": source.strip().splitlines(keepends=True)}


cells = [
    markdown("""
# FurGood Micro-Sponsor | Adoption-risk model

This notebook reproduces the LightGBM models in the browser demo. The target is whether a listing remains unadopted at day 30 after publication (historical `AdoptionSpeed >= 3`). The result helps inform care suggestions when intake information is available. Clinical care and prices in the demo follow transparent rules.

**Kaggle setup.** Add the AI Fur Good competition data as a notebook input. The notebook also accepts the original [PetFinder.my Adoption Prediction competition data](https://www.kaggle.com/competitions/petfinder-adoption-prediction/data). Locally, set `FURGOOD_DATA` to the supplied ZIP or the original labeled CSV. Only the labeled training table is read, without scraping or calls to PetFinder.my. The code below is shared with the deployed model trainer.
"""),
    code("""
import csv
import io
import json
import os
from contextlib import ExitStack
from pathlib import Path
from zipfile import ZipFile

import lightgbm as lgb
import numpy as np
from scipy.stats import rankdata

print(f"LightGBM {lgb.__version__} · NumPy {np.__version__}")
"""),
    code(shared),
    code("""
configured = os.environ.get("FURGOOD_DATA")
if configured:
    data_path = Path(configured)
else:
    candidates = []
    for path in sorted(Path("/kaggle/input").rglob("train.csv")):
        if not {"petfinder-adoption-prediction", "petfinder-ai-fur-good"}.intersection(path.parts):
            continue
        with path.open(encoding="utf-8-sig", newline="") as file:
            fields = set(next(csv.reader(file), []))
        if {"AdoptionSpeed", "RescuerID", "Health"}.issubset(fields):
            candidates.append(path)
    if not candidates:
        raise FileNotFoundError("Attach the AI Fur Good competition data or set FURGOOD_DATA.")
    data_path = min(candidates, key=lambda path: "petfinder-ai-fur-good" not in path.parts)

features, outcomes, rescuers = read_examples(data_path)
print(f"Eligible listings: {len(outcomes):,}; unique rescue groups: {len(np.unique(rescuers)):,}")
print(f"Overall positive-label fraction: {outcomes.mean():.1%}")
for species, name in [(1, "Dog"), (2, "Cat")]:
    mask = features[:, 1] == species
    print(f"{name}: {mask.sum():,}, unadopted at day 30: {outcomes[mask].mean():.1%}")
"""),
    markdown("""
## Validation

Rescuer identifiers define disjoint training, tuning and final evaluation groups. The four-input LightGBM baseline uses age, species, vaccination and health. The expanded model adds 11 listing fields or derived features. Tree size and boosting rounds are selected on the tuning split and refitted on the development split. Additional masked copies of training rows teach the expanded model to route unknown optional values. Both models use the same final holdout.
"""),
    code("""
artifact, model, baseline, holdout, predictions, baseline_predictions = run_experiment(features, outcomes, rescuers)
test_labels = outcomes[holdout]
prevalence_baseline = float(outcomes[~holdout].mean())
print(f"{'Model':<26} {'ROC AUC':>9} {'Brier':>9}")
print(f"{'Training prevalence':<26} {0.5:>9.4f} {np.mean((test_labels - prevalence_baseline) ** 2):>9.4f}")
print(f"{'Four-input LightGBM':<26} {auc(test_labels, baseline_predictions):>9.4f} {np.mean((test_labels - baseline_predictions) ** 2):>9.4f}")
print(f"{'Expanded LightGBM':<26} {auc(test_labels, predictions):>9.4f} {np.mean((test_labels - predictions) ** 2):>9.4f}")
print(json.dumps(artifact["evaluation"], indent=2))
"""),
    markdown("""
## Error and missing-data analysis

The fixed threshold below is for diagnosis only. False positives are listings the model flags as higher risk despite adoption by day 30. False negatives are listings below that threshold that remained unadopted. Slice estimates are descriptive, with greater uncertainty for smaller groups. These historical listing signals can reflect earlier placement practices and may shift over time. Shelter duration is outside the historical inputs and is used by the product only for care suggestions.
"""),
    code("""
test_features = features[holdout]
print(f"{'Slice':<18} {'n':>6} {'ROC AUC':>9} {'Brier':>8} {'False +':>8} {'False -':>8}")
for label, mask in [
    ("All", np.ones(len(test_labels), dtype=bool)),
    ("Dogs", test_features[:, 1] == 1),
    ("Cats", test_features[:, 1] == 2),
    ("Under 12 months", test_features[:, 0] < 12),
    ("12+ months", test_features[:, 0] >= 12),
]:
    truth, scores = test_labels[mask], predictions[mask]
    high = scores >= 0.5
    print(f"{label:<18} {len(truth):>6} {auc(truth, scores):>9.4f} {np.mean((truth - scores) ** 2):>8.4f} "
          f"{np.sum(high & ~truth):>8} {np.sum(~high & truth):>8}")

partial = test_features.astype(float)
partial[:, 4::2] = np.nan
partial_predictions = model.predict(partial)
print(f"Illustrative partial-field ROC AUC: {auc(test_labels, partial_predictions):.4f}")
"""),
    markdown("""
## Export and browser compatibility

The website evaluates the compact tree JSON entirely in JavaScript. The following independent traversal checks exported tree thresholds, leaf values and missing branches against LightGBM. The repository training command additionally runs the production JavaScript implementation on the same parity cases. The notebook exports only model weights and aggregate metrics.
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
    (artifact["trees"], test_features, predictions),
    (artifact["baselineTrees"], test_features[:, :4], baseline_predictions),
    (artifact["trees"], partial[:100], partial_predictions[:100]),
]:
    actual = [evaluate_export(trees, row) for row in rows]
    np.testing.assert_allclose(actual, expected, rtol=0, atol=1e-12)

result_path = Path("model.json")
result_path.write_text(json.dumps(artifact, separators=(",", ":")) + "\\n", encoding="utf-8")
print(f"Verified {2 * len(test_features) + 100:,} predictions; exported {result_path.stat().st_size:,} bytes.")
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
