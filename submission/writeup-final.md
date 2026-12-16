# FurGood Micro-Sponsor

FurGood uses a dedicated Cloudflare D1 ledger for simulated sponsorships. The Judge Dashboard includes payout review and editable pilot cost assumptions.

- **Live demo:** [FurGood Micro-Sponsor](https://furgood-ledger-review.kh-ng-gian-l-7462.chatgpt.site/) · [Judge Dashboard](https://furgood-ledger-review.kh-ng-gian-l-7462.chatgpt.site/#dashboard).
- **Public source:** [FurGood source on GitHub](https://github.com/dinhkimnguyenvn-sketch/furgood-micro-sponsor/tree/codex/furgood-ledger-review).
- **Reproducible model:** [Public Kaggle Notebook, version 3](https://www.kaggle.com/code/kimnguyninh/furgood-adoption-risk-lightgbm-browser-model?scriptVersionId=383766628) · [Notebook source on GitHub](https://github.com/dinhkimnguyenvn-sketch/furgood-micro-sponsor/blob/codex/furgood-ledger-review/submission/furgood-adoption-model.ipynb).
- **Demo video:** [FurGood YouTube walkthrough, 1:19](https://youtu.be/mNzBHf4th5k).

## What FurGood does

People may want to help an animal in a shelter without knowing how much to give or where the money will go. FurGood makes the choice concrete. A supporter browses rescue profiles, selects a specific care expense such as deworming, food, or a veterinary visit, and sees the remaining campaign goal. The Judge & Shelter Dashboard accepts a new dog or cat intake and calculates an adoption-risk estimate and suggested care basket immediately.

## Who pays and where the money goes

The supporter pays the listed care-item amount. In a production deployment, each approved shelter or independent rescuer would have a verified payout account. A payment provider would collect the supporter’s payment into that account or route the verified payout to it, with PetFinder.my connecting the profile to the approved beneficiary. FurGood proposes that 100% of the listed item amount goes to the beneficiary, with provider fees separately sponsored or disclosed before confirmation. The prototype charges no platform fee.

All payment methods are simulated. The review build enforces atomic item and campaign caps. Public balance reads use one summary row per funded item. An insert trigger updates that row in the same write, and a migration builds summaries from existing contributions. Visible galleries refresh every 12–14 seconds. A retry after reload reuses its request ID. In the revised walkthrough, a lost response after RM10 is recovered with one receipt. A stale RM50 checkout is rejected, then RM40 closes the item and both browsers show RM235. The checkout collects no payment credentials. Care items represent rescue expenses without inventory or delivery.

## How the model works and what we validated

We use the official PetFinder.my Adoption Prediction training table supplied in the hackathon data archive. The target is still being unadopted 30 days after listing. The baseline uses age, species, vaccination status, and health. The tabular model adds 11 listing features, including media counts and description length. When a description is supplied, the browser also uses TF-IDF word features. The expanded model combines tabular trees, trees using SVD text coordinates, and a regularized lexical classifier. Photo and video counts are metadata. The model does not analyse image pixels.

We group by `RescuerID` so listings from a rescuer do not cross splits. Vocabulary, IDF, SVD, and lexical coefficients are fitted on training records only. We select tree settings and blend weights on the grouped tuning split, refit on 12,145 development listings, then evaluate on 2,848 listings from held-out rescuers. We have inspected those results during iteration, so a fresh temporal cohort is the next test of generalization. Version 3 ran on Kaggle CPU in 66.3 seconds using official competition input and exported the model, calibration and bootstrap intervals. The source also verifies the JavaScript port against the reference predictions, including descriptions and missing optional fields.

| Model | ROC AUC ↑ | Brier ↓ | Log loss ↓ | Browser median / p95 |
| --- | ---: | ---: | ---: | ---: |
| Four-input LightGBM | 0.6341 | 0.2367 | 0.6661 | <0.1 / 0.1 ms |
| Expanded tabular LightGBM | 0.6967 | **0.2214** | **0.6337** | 0.1 / 0.3 ms |
| Expanded model with description | **0.6999** | 0.2224 | 0.6363 | 0.5 / 0.9 ms |

The description model adds 0.0032 AUC. A paired bootstrap of 1,119 held-out rescuers gives a 95% interval of **−0.0008 to 0.0072** for that gain. The interval includes zero. The tabular score retains lower observed probability error. The JavaScript and Python pipelines matched on **8,644** predictions, including 100 cases with missing fields. Latency covers scoring and text processing in 100 timed desktop Edge runs per mode after warm-up. Initial bundle transfer is excluded.

The text model reached AUC 0.7180 for dogs and 0.6683 for cats. For cats under 12 months with at least three photos and descriptions shorter than 80 characters, AUC was 0.6000 on 94 listings. This slice motivates validation with a larger cohort. It does not identify the cause of the errors.

Our photo audit used luminance, contrast, clipping, edges, aspect ratio and supplied metadata on 14,652 listings. Adding them reduced held-out AUC from 0.6963 to 0.6928 and kitten-slice AUC from 0.6135 to 0.5748. The deployed score excludes them. The Notebook can rerun this adoption-timing experiment as an optional step.

## From prediction to a care item

The basket uses a Platt-calibrated tabular score for the 65% trigger when listing details are available. Calibration was fitted on four rescue-group folds within development data. On the held-out set, Brier fell from 0.2214 to 0.2207 and log loss from 0.6337 to 0.6321. ROC AUC stayed at 0.6967 because the mapping preserves ranking. The text score remains a separate adoption estimate. The calibration test represents the historical tabular input distribution, so reliability with sparse intake fields still needs validation.

The basket offers 30-day foster care when a significant injury is reported, after 30 days in the shelter, or at a calibrated care score of at least 65%. The injury route covers cases such as Max, whose 96/100 urgency and 59% adoption risk answer different questions. The shelter-duration rule changes the care plan while the adoption estimate stays anchored to listing day. Pet cards show vaccination, sterilization, and days in shelter, with unknown fields marked explicitly. A supporter can fund an entire item or select a contribution of up to RM10. For example, an RM50 examination can be funded in one action or split into RM10 contributions, subject to the remaining campaign budget.

## Operating cost and viability

| Monthly scenario at 1,000 active users | Conversion | Average contribution | Gross care funding |
| --- | ---: | ---: | ---: |
| Low conversion | 0.5% | RM10 | RM50 |
| Conservative | 2% | RM20 | RM400 |
| Target | 5% | RM25 | RM1,250 |

Browser scoring adds US$0 in inference API charges. The cost simulator uses editable assumptions for provider fees, refunds, reviewer time and hosting. At the target scenario, 3% refunds leave RM1,212.50 for care. A separate sponsor budget of RM92.50 covers fees of 2% + RM0.50 per contribution, five eight-minute reviews at RM30/hour, and RM22.50 for hosting and ledger. These are planning assumptions. [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

The Judge Dashboard offers five synthetic payout cases. It holds duplicate and inflated invoices, unverified beneficiaries and missing clinic confirmations. Eligible claims still need manual approval. Real deployment would enforce these checks on the server and reconcile signed provider events before payout.

One external client tested the hosted D1 ledger on 16 December 2026. At eight reads per second for 60 seconds, all 480 reads succeeded (109 ms median, 187 ms p95). In a separate mixed burst, 100 reads succeeded (137 ms p95), five of 32 distinct RM10 attempts were recorded and 27 were rejected at the RM50 cap (408 ms p95 across write responses). Another 24 requests sharing one ID produced one write and one receipt. Latencies include the network. These results apply to the measured traffic profiles.

We would recruit a shelter and an independent rescuer for an opt-in pilot and list only care backed by a clinic quote or verifiable expense. Assign visitors once at first exposure to either full funding first or RM10 first. Keep both checkout choices, the same pets and the same budgets in each arm. Measure settled care funding after refunds and fees per unique exposed visitor, alongside checkout completion, payout holds, disputes and reviewer time. Attribute outcomes by original assignment and report uncertainty. Expand only if the measured funding covers operating costs and flagged claims can be reviewed before release. We have no verified donor outcomes yet, so conversion lift remains unmeasured.
