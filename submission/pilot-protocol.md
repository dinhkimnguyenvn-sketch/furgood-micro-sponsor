# FurGood partner pilot

The first partner pilot requires a shelter or independent rescuer with a verified payout account and clinic-backed care items. Invite only consenting visitors and start with a small monitored cohort. Both arms see the same pets, prices and payment options. Randomly assign visitors once before exposure. Preserve the assignment on repeat visits. One arm sees the RM10 action first and the other sees full funding first.

Before launch, record the target duration, sample size and refund observation window. Set the minimum improvement worth acting on with the partner and decide the budget for fees and manual review. Keep both arms open for the same period, then wait for settlement and the agreed refund window. Include every eligible exposed visitor in their original arm, including people who never started checkout.

Export an anonymized CSV with one row per visitor. Store assignment and deduplication in the provider or partner system. Exclude identifiers and include zero amounts for visitors without a contribution. Use the portion of the fee actually charged after provider adjustments. Values are in RM.

```csv
arm,settled_rm,refunded_rm,provider_fees_rm
```

Allowed arms are `rm10_first` and `full_first`. Run `python tools/analyze_pilot.py observations.csv`. The main comparison is the difference in net care funding per exposed visitor after fees and refunds. The interval uses an approximate normal model for independent visitors. Report it as exploratory if donations are sparse or the sample is small. The converter count is based on at least one settled payment per visitor.

Use a separate payout register to measure active minutes per claim, time to resolution, holds, disputes and reviewer coverage. Keep account verification and invoice evidence in the partner's authorized system. Pause on any unexplained reconciliation difference. Expand only once the settled ledger reconciles, the partner can clear flagged claims before payout, and measured costs fit the sponsor budget. The pilot has no observed outcomes yet.
