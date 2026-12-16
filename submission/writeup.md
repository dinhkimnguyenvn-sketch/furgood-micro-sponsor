# FurGood Micro-Sponsor

**Submission draft.**

- **Live demo:** [FurGood on Sites](https://furgood-micro-sponsor.kh-ng-gian-l-7462.chatgpt.site/) · [Judge Dashboard](https://furgood-micro-sponsor.kh-ng-gian-l-7462.chatgpt.site/#dashboard).
- **Public source:** [FurGood Micro-Sponsor on GitHub](https://github.com/dinhkimnguyenvn-sketch/furgood-micro-sponsor).
- **Reproducible model:** [Public Kaggle Notebook](https://www.kaggle.com/code/kimnguyninh/furgood-adoption-risk-lightgbm-browser-model) · [Notebook source on GitHub](furgood-adoption-model.ipynb).
- **Demo video:** [FurGood’s one-minute YouTube demo](https://youtu.be/wdhCgTLhq1s).

## What FurGood does

People may want to help an animal in a shelter without knowing how much to give or where the money will go. FurGood makes the choice concrete. A supporter browses rescue profiles, selects a specific care expense such as deworming, food, or a veterinary visit, and sees the remaining campaign goal. The Judge & Shelter Dashboard accepts a new dog or cat intake and calculates an adoption-risk estimate and suggested care basket immediately.

## Who pays and where the money goes

The supporter pays the listed care-item amount. In a production deployment, each approved shelter or independent rescuer would have a verified payout account. A payment provider would collect the supporter’s payment into that account or route the verified payout to it, with PetFinder.my connecting the profile to the approved beneficiary. FurGood proposes that 100% of the listed item amount goes to the beneficiary, with provider fees separately sponsored or disclosed before confirmation. The prototype charges no platform fee.

All checkout options are simulations, including Touch ’n Go, GrabPay, cards, and PayPal Sandbox. The public demo writes contributions to a shared Cloudflare D1 ledger. The server checks the care item and amount against the catalogue, applies the campaign cap atomically, deduplicates retries, and limits submissions. Browsers refresh aggregate balances every 12 seconds while the gallery is visible. Receipts stay with the contributing browser, and a public ledger read only exposes totals. In the recording, two independent browsers share an isolated ledger using the same schema and application code. Max’s total goes from RM185 to RM195 after a RM10 contribution and to RM245 after a full RM50 sponsorship. The second browser updates automatically, and the total persists after reload. No money moves and the application does not collect payment credentials. Care items represent rescue expenses without inventory or delivery.

## How the model works and what we validated

We use the official PetFinder.my Adoption Prediction training table supplied in the hackathon data archive. The target is still being unadopted 30 days after listing. The baseline uses age, species, vaccination status, and health. The tabular model adds 11 listing features, including media counts and description length. When a description is supplied, the browser also uses TF-IDF word features. The expanded model combines tabular trees, trees using SVD text coordinates, and a regularized lexical classifier. Photo and video counts are metadata. The model does not analyse image pixels.

We group by `RescuerID` so listings from a rescuer do not cross splits. Vocabulary, IDF, SVD, and lexical coefficients are fitted on training records only. We select tree settings and blend weights on the grouped tuning split, refit on 12,145 development listings, then evaluate on 2,848 listings from held-out rescuers. We have inspected those results during iteration, so a fresh temporal cohort is the next test of generalization. The published Kaggle run completed in 61.2 seconds on CPU using the official competition input and exported the model and calibration. The source also verifies the JavaScript port against the reference predictions, including descriptions and missing optional fields.

| Model | ROC AUC ↑ | Brier ↓ | Log loss ↓ | Browser median / p95 |
| --- | ---: | ---: | ---: | ---: |
| Four-input LightGBM | 0.6341 | 0.2367 | 0.6661 | <0.1 / 0.1 ms |
| Expanded tabular LightGBM | 0.6967 | **0.2214** | **0.6337** | 0.1 / 0.3 ms |
| Expanded model with description | **0.6999** | 0.2224 | 0.6363 | 0.5 / 0.9 ms |

The description model adds 0.0032 AUC over the tabular model, with slightly worse probability error. The JavaScript and Python pipelines matched on **8,644** predictions across all three modes, including 100 cases with missing fields. Latency is from 100 timed inferences per mode in desktop Edge, after 30 warm-up calls on a synthetic intake. It includes text processing and scoring, while initial asset transfer is separate. The app loads the model bundle with the dashboard.

The text model reached AUC 0.7180 for dogs and 0.6683 for cats. For cats under 12 months with at least three photos and descriptions shorter than 80 characters, AUC was 0.6000 on 94 listings. This slice motivates validation with a larger cohort. It does not identify the cause of the errors.

In a separate experiment, we measured luminance, contrast, dark and bright clipping, edges and aspect ratio from the first original photo, plus crop and animal-label confidence from the supplied metadata. Both sources were available for 14,652 listings. With the same grouped split and tree settings, adding these features reduced AUC from 0.6963 to 0.6928. It also reduced AUC from 0.6135 to 0.5748 on the 94-listing kitten slice. The deployed score excludes these image features. The Notebook includes an opt-in photo audit to reproduce the experiment on Kaggle. This experiment measures how the image features affect adoption-timing forecasts.

## From prediction to a care item

The basket uses a Platt-calibrated tabular score for the 65% trigger when listing details are available. Calibration was fitted on four rescue-group folds within development data. On the held-out set, Brier fell from 0.2214 to 0.2207 and log loss from 0.6337 to 0.6321. ROC AUC stayed at 0.6967 because the mapping preserves ranking. The text score remains a separate adoption estimate. The calibration test represents the historical tabular input distribution, so reliability with sparse intake fields still needs validation.

The basket offers 30-day foster care when a significant injury is reported, after 30 days in the shelter, or at a calibrated care score of at least 65%. The injury route covers cases such as Max, whose 96/100 urgency and 59% adoption risk answer different questions. The shelter-duration rule changes the care plan while the adoption estimate stays anchored to listing day. Pet cards show vaccination, sterilization, and days in shelter, with unknown fields marked explicitly. A supporter can fund an entire item or select a contribution of up to RM10. For example, an RM50 examination can be funded in one action or split into RM10 contributions, subject to the remaining campaign budget.

## Operating cost and viability

| Monthly scenario at 1,000 active users | Conversion | Average contribution | Gross care funding |
| --- | ---: | ---: | ---: |
| Conservative | 2% | RM20 | RM400 |
| Target | 5% | RM25 | RM1,250 |

Both conversion rates are planning assumptions. Static hosting is budgeted at US$0 within Netlify's free-tier allowance, and running the bundled model adds US$0.00 in per-inference API charges per 1,000 active users. The shared ledger is a production design, with a US$0 free-tier assumption and a US$5 monthly sensitivity case. At an illustrative RM4.50 per US dollar, US$5 equals RM22.50. That is 5.63% of conservative funding and 1.80% of target funding. Payment processing, fraud tooling, and any paid hosting upgrades are outside this estimate. [Netlify pricing](https://www.netlify.com/pricing/) · [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

The server ledger is authoritative for demo contributions. For real payments, a pilot would add signed provider webhooks, unique payment-event IDs, verified beneficiary accounts, and reconciliation before releasing funds. An independent rescuer would submit a clinic quote or invoice for review. A reviewer would confirm its reference and amount with the clinic and check for reuse. A new beneficiary would start with low payout limits and manual approval. Higher limits would depend on verified invoices and reconciled payment history, with pending holds and review for discrepancies.

The datasets contain no eligible donor exposures or verified payments. A donor propensity model or claim of improved conversion would be premature. An opt-in pilot could randomize supporters between full-item checkout and RM10 shares while holding the care inventory constant. We would compare verified gross funding per exposed visitor, completion rates, refunds, and abuse before tuning the care cutoff or training on donor behaviour.
