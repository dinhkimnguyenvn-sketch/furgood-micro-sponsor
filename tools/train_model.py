"""Train the browser model from the labeled PetFinder.my CSV in the supplied ZIP."""

import argparse
import csv
import io
import json
import re
import subprocess
import unicodedata
from collections import Counter
from contextlib import ExitStack
from pathlib import Path
from zipfile import ZipFile

import lightgbm as lgb
import numpy as np
from scipy.stats import rankdata
from scipy.sparse import csr_matrix
from scipy.sparse.linalg import svds
from scipy.optimize import minimize
from scipy.special import expit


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
TEXT_PATTERN = re.compile(r"[a-z][a-z0-9]+|[\u3400-\u9fff]")
OUTCOME_TERMS = {"adopted", "rehomed", "reserved", "sold"}


def read_examples(path, with_pet_ids=False):
    features, outcomes, rescuers, descriptions, pet_ids = [], [], [], [], []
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
            descriptions.append(row["Description"])
            pet_ids.append(row["PetID"])
    result = np.asarray(features), np.asarray(outcomes), np.asarray(rescuers), np.asarray(descriptions)
    return (*result, np.asarray(pet_ids)) if with_pet_ids else result


def description_terms(text):
    tokens = TEXT_PATTERN.findall(unicodedata.normalize("NFKC", text).lower())
    return [token for token in tokens if token not in OUTCOME_TERMS]


def tfidf_matrix(documents, vocabulary, idf):
    indices, values, offsets = [], [], [0]
    for tokens in documents:
        counts = Counter(vocabulary[token] for token in tokens if token in vocabulary)
        row = [(index, (1 + np.log(count)) * idf[index]) for index, count in sorted(counts.items())]
        norm = np.sqrt(sum(value * value for _, value in row))
        indices.extend(index for index, _ in row)
        values.extend(value / norm for _, value in row)
        offsets.append(len(indices))
    return csr_matrix((values, indices, offsets), shape=(len(documents), len(vocabulary)))


def fit_text_projection(documents, components=16):
    counts = Counter(term for tokens in documents for term in set(tokens))
    terms = sorted((term for term, count in counts.items() if 5 <= count <= 0.9 * len(documents)),
                   key=lambda term: (-counts[term], term))[:1500]
    vocabulary = dict(zip(terms, range(len(terms))))
    idf = np.round([1 + np.log((1 + len(documents)) / (1 + counts[term])) for term in terms], 7)
    matrix = tfidf_matrix(documents, vocabulary, idf)
    _, _, basis = svds(matrix, k=components, random_state=42)
    basis = basis[::-1].T
    signs = np.sign(basis[np.abs(basis).argmax(axis=0), np.arange(components)])
    basis = np.round(basis * signs, 7)
    return {"terms": terms, "idf": idf.tolist(), "basis": basis.tolist(), "excluded": sorted(OUTCOME_TERMS)}


def project_text(documents, projection):
    vocabulary = dict(zip(projection["terms"], range(len(projection["terms"]))))
    matrix = tfidf_matrix(documents, vocabulary, projection["idf"])
    return np.round(matrix @ np.asarray(projection["basis"]), 7)


def lexical_terms(tokens):
    return tokens + [a + " " + b for a, b in zip(tokens, tokens[1:])]


def fit_lexical_model(documents, labels):
    counts = Counter(term for tokens in documents for term in set(tokens))
    terms = sorted((term for term, count in counts.items() if 3 <= count <= 0.9 * len(documents)),
                   key=lambda term: (-counts[term], term))[:14000]
    vocabulary = dict(zip(terms, range(len(terms))))
    idf = np.round([1 + np.log((1 + len(documents)) / (1 + counts[term])) for term in terms], 7)
    matrix = tfidf_matrix(documents, vocabulary, idf)
    # Log-count ratios upweight terms associated with the label in this training split.
    positive = 1 + np.asarray(matrix[labels].sum(axis=0)).ravel()
    negative = 1 + np.asarray(matrix[~labels].sum(axis=0)).ravel()
    ratios = np.log((positive / positive.sum()) / (negative / negative.sum()))
    scaled = matrix.multiply(ratios).tocsr()
    regularization = 0.35

    def objective(weights):
        score = scaled @ weights[:-1] + weights[-1]
        residual = expit(score) - labels
        loss = np.logaddexp(0, score).sum() - labels @ score
        loss += regularization * (weights[:-1] @ weights[:-1]) / 2
        grad = scaled.T @ residual + regularization * weights[:-1]
        return loss, np.append(grad, residual.sum())

    fit = minimize(objective, np.zeros(len(terms) + 1), jac=True, method="L-BFGS-B", options={"maxiter": 400})
    return {"terms": terms, "idf": idf.tolist(), "weights": np.round(fit.x[:-1] * ratios, 7).tolist(),
            "intercept": float(fit.x[-1])}


def predict_lexical(documents, lexical):
    vocabulary = dict(zip(lexical["terms"], range(len(lexical["terms"]))))
    matrix = tfidf_matrix(documents, vocabulary, lexical["idf"])
    return expit(matrix @ np.asarray(lexical["weights"]) + lexical["intercept"])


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


def augment_optional_fields(features, labels, names):
    rng = np.random.default_rng(77)
    indices = rng.choice(len(features), len(features) // 4, replace=False)
    partial = features[indices].astype(float)
    optional = partial[:, 4:len(ALL_FEATURES) - int(len(names) > len(ALL_FEATURES))]
    mask = rng.random(optional.shape) < rng.uniform(0.15, 0.95, (len(partial), 1))
    optional[mask] = np.nan
    return lgb.Dataset(np.vstack([features, partial]), label=np.concatenate([labels, labels[indices]]),
                       feature_name=list(names))


def run_experiment(features, outcomes, rescuers, descriptions):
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
    def tune(matrix, names):
        best = (-1, None, None)
        for leaves, min_leaf in ((12, 60), (24, 50), (32, 80)):
            validation_data = lgb.Dataset(matrix[validation], label=outcomes[validation], feature_name=list(names))
            parameters = {**baseline_parameters, "metric": "auc", "learning_rate": 0.045,
                          "num_leaves": leaves, "min_data_in_leaf": min_leaf,
                          "feature_fraction": 0.9, "lambda_l2": 2}
            candidate = lgb.train(
                parameters, augment_optional_fields(matrix[tune_train], outcomes[tune_train], names),
                num_boost_round=400, valid_sets=[validation_data], callbacks=[lgb.early_stopping(35, verbose=False)],
            )
            score = candidate.best_score["valid_0"]["auc"]
            if score > best[0]:
                best = score, parameters, candidate.best_iteration
        return best[1:]

    parameters, rounds = tune(features, ALL_FEATURES)
    tuning_tabular = lgb.train(parameters, augment_optional_fields(features[tune_train], outcomes[tune_train], ALL_FEATURES),
                              num_boost_round=rounds)
    tabular = lgb.train(parameters, augment_optional_fields(features[train], outcomes[train], ALL_FEATURES), num_boost_round=rounds)

    documents = [description_terms(text) for text in descriptions]
    text_features = ALL_FEATURES + tuple(f"TextSVD{i + 1}" for i in range(16))
    tuning_projection = fit_text_projection([doc for doc, use in zip(documents, tune_train) if use])
    tuning_matrix = np.column_stack((features, project_text(documents, tuning_projection)))
    parameters, rounds = tune(tuning_matrix, text_features)
    tuning_model = lgb.train(parameters, augment_optional_fields(tuning_matrix[tune_train], outcomes[tune_train], text_features),
                            num_boost_round=rounds)
    projection = fit_text_projection([doc for doc, use in zip(documents, train) if use])
    matrix = np.column_stack((features, project_text(documents, projection)))
    model = lgb.train(parameters, augment_optional_fields(matrix[train], outcomes[train], text_features), num_boost_round=rounds)
    lexical_documents = [lexical_terms(tokens) for tokens in documents]
    tuning_lexical = fit_lexical_model([doc for doc, use in zip(lexical_documents, tune_train) if use], outcomes[tune_train])
    val_words = predict_lexical([doc for doc, use in zip(lexical_documents, validation) if use], tuning_lexical)
    val_svd = tuning_model.predict(tuning_matrix[validation])
    val_tabular = tuning_tabular.predict(features[validation])
    weights = [(tab / 10, svd / 10, (10 - tab - svd) / 10) for tab in range(11) for svd in range(11 - tab)]
    blend = max(weights, key=lambda w: auc(outcomes[validation], w[0]*val_tabular + w[1]*val_svd + w[2]*val_words))
    lexical = fit_lexical_model([doc for doc, use in zip(lexical_documents, train) if use], outcomes[train])

    test_features, test_labels = features[holdout], outcomes[holdout]
    lexical_predictions = predict_lexical([doc for doc, use in zip(lexical_documents, holdout) if use], lexical)
    baseline_predictions = baseline.predict(test_features[:, :4])
    tabular_predictions = tabular.predict(test_features)
    predictions = blend[0]*tabular_predictions + blend[1]*model.predict(matrix[holdout]) + blend[2]*lexical_predictions
    def log_loss(scores):
        clipped = np.clip(scores, 1e-15, 1 - 1e-15)
        return round(float(-np.mean(np.where(test_labels, np.log(clipped), np.log1p(-clipped)))), 4)

    report = {
        "trainingListings": int(train.sum()),
        "holdoutListings": int(holdout.sum()),
        "holdoutRocAuc": round(auc(test_labels, predictions), 4),
        "baselineRocAuc": round(auc(test_labels, baseline_predictions), 4),
        "tabularRocAuc": round(auc(test_labels, tabular_predictions), 4),
        "holdoutBrier": round(float(np.mean((predictions - test_labels) ** 2)), 4),
        "tabularBrier": round(float(np.mean((tabular_predictions - test_labels) ** 2)), 4),
        "baselineBrier": round(float(np.mean((baseline_predictions - test_labels) ** 2)), 4),
        "holdoutLogLoss": log_loss(predictions),
        "tabularLogLoss": log_loss(tabular_predictions),
        "baselineLogLoss": log_loss(baseline_predictions),
    }
    artifact = {
        "library": f"LightGBM {lgb.__version__}",
        "source": CSV_MEMBER,
        "target": "AdoptionSpeed >= 3",
        "features": text_features,
        "textProjection": projection,
        "lexicalModel": lexical,
        "blend": blend,
        "listingKeys": [key for _, key in LISTING_FIELDS],
        "evaluation": report,
        "trees": [export_tree(info["tree_structure"]) for info in model.dump_model()["tree_info"]],
        "tabularTrees": [export_tree(info["tree_structure"]) for info in tabular.dump_model()["tree_info"]],
        "baselineTrees": [export_tree(info["tree_structure"]) for info in baseline.dump_model()["tree_info"]],
    }
    return artifact, holdout, (baseline_predictions, tabular_predictions, predictions), (model, tabular), matrix, lexical_predictions


def parity_cases(descriptions, holdout, models, matrix, predictions, lexical_predictions, blend):
    test_features = matrix[holdout]
    partial = test_features[:100].astype(float)
    partial[:, 4:len(ALL_FEATURES)-1:2] = np.nan
    basic, tabular, expanded = predictions
    text = descriptions[holdout]
    expanded_inputs = [{**browser_input(row, True), "description": doc, "useTextModel": True}
                       for row, doc in zip(test_features, text)]
    partial_inputs = [{**browser_input(row, True), "description": doc, "useTextModel": True}
                      for row, doc in zip(partial, text)]
    model, tabular_model = models
    partial_predictions = (blend[0]*tabular_model.predict(partial[:, :len(ALL_FEATURES)])
                           + blend[1]*model.predict(partial) + blend[2]*lexical_predictions[:len(partial)])
    return {
        "inputs": [browser_input(row, False) for row in test_features]
                  + [browser_input(row, True) for row in test_features] + expanded_inputs + partial_inputs,
        "expected": np.concatenate((basic, tabular, expanded, partial_predictions)).tolist(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data_path", type=Path, help="Supplied ZIP or the original labeled train.csv")
    args = parser.parse_args()
    features, outcomes, rescuers, descriptions = read_examples(args.data_path)
    artifact, holdout, predictions, models, matrix, lexical_predictions = run_experiment(features, outcomes, rescuers, descriptions)
    (ROOT / "src/model.json").write_text(json.dumps(artifact, separators=(",", ":")) + "\n", encoding="utf-8")
    payload = parity_cases(descriptions, holdout, models, matrix, predictions, lexical_predictions, artifact["blend"])
    subprocess.run(["node", "tools/precompute.mjs"], input=json.dumps(payload), text=True, cwd=ROOT, check=True)
    print(json.dumps(artifact["evaluation"], indent=2))


if __name__ == "__main__":
    main()
