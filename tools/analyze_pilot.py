"""Summarize an independently randomized pilot from one row per eligible visitor."""

import argparse
import csv
import json
import math
from decimal import Decimal
from pathlib import Path
from statistics import mean, variance


ARMS = ("rm10_first", "full_first")
FIELDS = ("arm", "settled_rm", "refunded_rm", "provider_fees_rm")


def summarize(path):
    visits = {arm: [] for arm in ARMS}
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if tuple(reader.fieldnames or ()) != FIELDS:
            raise ValueError(f"Expected columns: {', '.join(FIELDS)}")
        for number, row in enumerate(reader, start=2):
            if row["arm"] not in visits:
                raise ValueError(f"Row {number}: unknown trial arm")
            try:
                settled, refunded, fees = (Decimal(row[key]) for key in FIELDS[1:])
                if any(not value.is_finite() or not 0 <= value <= 1_000_000 or value != round(value, 2)
                       for value in (settled, refunded, fees)) or refunded > settled:
                    raise ValueError()
            except (ArithmeticError, TypeError, ValueError) as error:
                raise ValueError(f"Row {number}: invalid amounts in RM") from error
            visits[row["arm"]].append((settled, refunded, fees))
    if min(map(len, visits.values())) < 2:
        raise ValueError("Include at least two exposed visitors per arm before computing the comparison")

    result, net_by_arm = {}, {}
    for arm, rows in visits.items():
        donors = sum(settled > 0 for settled, _, _ in rows)
        net = [float(settled - refunded - fees) for settled, refunded, fees in rows]
        net_by_arm[arm] = net
        result[arm] = {
            "visitors": len(rows), "settled_donors": donors, "conversion": round(donors / len(rows), 5),
            "settled_rm": float(sum(row[0] for row in rows)),
            "refunded_rm": float(sum(row[1] for row in rows)),
            "provider_fees_rm": float(sum(row[2] for row in rows)),
            "net_rm_per_visitor": round(mean(net), 4),
        }
    small, full = (net_by_arm[arm] for arm in ARMS)
    difference = mean(small) - mean(full)
    margin = 1.96 * math.sqrt(variance(small) / len(small) + variance(full) / len(full))
    result["difference_rm10_minus_full"] = {
        "net_rm_per_visitor": round(difference, 4),
        "approximate_95_interval": [round(difference - margin, 4), round(difference + margin, 4)],
        "method": "Normal approximation for independent visitors; exploratory for sparse donations",
    }
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("observations", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(summarize(args.observations), indent=2))
    except (OSError, ValueError) as error:
        parser.error(str(error))
