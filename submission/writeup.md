# FurGood Micro-Sponsor

[Open the public demo](https://furgood-micro-sponsor.kh-ng-gian-l-7462.chatgpt.site/) · [Try a new intake](https://furgood-micro-sponsor.kh-ng-gian-l-7462.chatgpt.site/#dashboard)

**Submission draft.** Add the public Kaggle Notebook, GitHub repository, and YouTube links before submitting.

## What FurGood does

People may want to help an animal in a shelter without knowing how much to give or where the money will go. FurGood makes the choice concrete. A supporter browses rescue profiles, selects a specific care expense such as deworming, food, or a veterinary visit, and sees the remaining campaign goal. The Judge & Shelter Dashboard accepts a new dog or cat intake and calculates an adoption-risk estimate and suggested care basket immediately.

## Who pays and where the money goes

The supporter pays the listed care-item amount. In a production deployment, each approved shelter or independent rescuer would have a verified payout account. A payment provider would collect the supporter’s payment into that account or route the verified payout to it, with PetFinder.my connecting the profile to the approved beneficiary. FurGood proposes that 100% of the listed item amount goes to the beneficiary, with provider fees separately sponsored or disclosed before confirmation. The prototype charges no platform fee.

All checkout options in this submission are simulations, including Touch ’n Go, GrabPay, cards, and PayPal Sandbox. The prototype displays the simulated allocation, updates the funding bar in the browser, and issues a shareable demo receipt. It does not collect payment details, move funds, or synchronize balances between different devices. The items represent rescue-care expenses and involve no inventory, fulfilment, or delivery workflow.

## How the model works and what we validated

We use the official PetFinder.my Adoption Prediction training table supplied in the hackathon data archive. The target is still being unadopted 30 days after listing. The baseline uses age, species, vaccination status, and health. The expanded model adds 11 listing features, including sex, size, coat length, care status, media counts, adoption fee, and description length. The dashboard uses the baseline for a basic intake and the expanded model when optional listing details are present. Time in shelter affects care suggestions, as historical intake records lack that field. Care-item prices and treatment options follow explicit rules.

We separate listings by rescue group to keep related profiles out of both the development and final evaluation sets. We select tree size and boosting rounds on a separate grouped validation split, then refit using 12,145 development listings. On the same 2,848 held-out listings, ROC AUC increased from 0.6341 to 0.6967, and Brier score improved from 0.2367 to 0.2214. The notebook reports errors for dogs, cats, younger and older pets, and tests partially missing listing fields. The repository checks predictions from the JavaScript runtime against LightGBM on 5,796 cases.

The model captures patterns in historical listings and has limited discrimination. It can overestimate risk for some pets and miss others. Scores should support a rescuer’s judgment and care planning. We use the official offline files, with no scraping or requests to the live PetFinder.my platform.

## Operating cost and viability

At 1,000 monthly active users, 5% conversion, and RM25 per sponsorship, the estimate is **RM1,250 in monthly gross care funding**. Static hosting is budgeted at **US$0 per month** within a free tier. Model inference is **US$0.00 per 1,000 active users** because the browser evaluates bundled LightGBM trees. These are projected costs and funding, with payment processing and production fraud-monitoring costs excluded. The estimate represents money directed to rescue care, not FurGood revenue.

The current demo checks the remaining goal and coordinates writes between tabs on the same browser. For real payments we would make the server ledger authoritative, verify provider webhook signatures, deduplicate payment events using provider transaction IDs, and apply per-session and per-identity rate limits. Repeated or suspicious charges would trigger checkout challenges and manual review. Beneficiary verification and refunds would be handled by the approved operator and payment provider.
