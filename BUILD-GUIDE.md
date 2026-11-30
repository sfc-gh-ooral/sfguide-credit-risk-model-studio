# Build guide: Credit Risk Model Studio

How this pack is put together, how its numbers are defined, and how to adapt it to your own loan and bureau data with Cortex Code (CoCo). To install and run it, see the [README](README.md). The synthetic data and its planted stories are described in [data/README.md](data/README.md).

## Outcome and users

Consumer lenders often train default models on extracts in local notebooks, which copies personal data and makes it hard to show model risk reviewers what trained a model. This pack keeps features, training, versions, drift monitoring, documentation, and the early-warning queue in one Snowflake account.

| User | Screen | Decision they make in the app |
|---|---|---|
| Data scientist | Model workbench | Which sweep run to log, and whether the challenger beats the champion out of time |
| Model validator | Monitoring, Model card | Whether drift warrants a new version, and whether to approve the challenger |
| Portfolio risk manager | Portfolio, Early warning | Which rising-risk accounts get outreach, a watchlist flag, or a dismissal |

The **View as** switch only changes which buttons the UI enables. It isn't a Snowflake role; Live mode always runs as `CREDIT_RISK_STUDIO_ROLE`.

## Architecture

```mermaid
flowchart LR
  subgraph sf [Snowflake: CREDIT_RISK_STUDIO]
    gen[CRS_ SQL functions in setup.sql] --> raw[RAW: BORROWERS, LOANS, BUREAU_SNAPSHOTS_MONTHLY, PAYMENTS_MONTHLY, DEFAULTS]
    raw --> fs[FEATURES: LOAN_ATTRIBUTES and LOAN_BEHAVIOR feature views]
    raw --> spine[ML.TRAINING_SPINE]
    fs --> train[ML.TRAIN_MODELS]
    spine --> train
    train --> reg[CREDIT_DEFAULT_MODEL: V1 CHAMPION, V2 CHALLENGER]
    reg --> score[ML.SCORE_PORTFOLIO and SCORE_PORTFOLIO_TASK]
    score --> scores[ML.SCORES]
    reg --> mon[CREDIT_DEFAULT_V1_MONITOR]
    raw --> app[APP: PORTFOLIO_ACTIVE, EW_QUEUE, EXPECTED_LOSS, PSI_BY_MONTH, VINTAGE_CURVES, BOOK_TREND]
    scores --> app
    actions[APP: EW_ACTIONS, MODEL_APPROVALS]
  end
  subgraph appLayer [App]
    src[lib/credit-data.ts] --> sample[Sample: data/sample JSON]
    src --> live[Live: app/api via lib/live-queries.ts as CREDIT_RISK_STUDIO_ROLE]
  end
  live --> app
  live --> reg
  live --> mon
  live --> ai[AI_COMPLETE model card drafts]
  live --> actions
```

| Snowflake capability | Where it's used |
|---|---|
| Feature Store | Entity `LOAN`; feature views `LOAN_ATTRIBUTES` (loan terms) and `LOAN_BEHAVIOR` (bureau and payment behavior with 3- and 6-month windows) on Dynamic Tables |
| Snowflake ML | XGBoost three-run sweep per version inside `ML.TRAIN_MODELS`, in the warehouse |
| Model Registry | `CREDIT_DEFAULT_MODEL` V1 and V2, metrics, and the `CHAMPION`, `CHALLENGER`, and `PREVIOUS_CHAMPION` aliases |
| Model explainability (Preview) | `explain` Shapley values, the top three positive contributions stored as reason codes |
| ML Observability | `CREDIT_DEFAULT_V1_MONITOR` with the champion's training sample as baseline and a `FILE_TYPE` segment |
| Tasks | `SCORE_PORTFOLIO_TASK`, run once with `EXECUTE TASK` when a validator promotes V2 |
| `AI_COMPLETE` | Model card sections drafted from registry metrics and drift results |
| Least-privilege role | `CREDIT_RISK_STUDIO_ROLE` builds and owns only objects in `CREDIT_RISK_STUDIO`; the app writes rows only to `EW_ACTIONS` and `MODEL_APPROVALS`, and on promotion also moves model aliases and runs `SCORE_PORTFOLIO_TASK` |

**Point-in-time training.** `ML.TRAINING_SPINE` observes performing loans at months 3 and 9 on book and labels them 1 if their first 90+ DPD month falls in the next 12 months. Only loans with a full 12-month window are kept. `generate_training_set` joins features as of each observation date, so no future data leaks in.

**Out-of-time evaluation.** V1 trains on 2023-01 to 2024-09 vintages and V2 on 2023-01 to 2025-03; both are scored on the 2025-04 to 2025-06 vintages. The best sweep run by out-of-time AUC is logged; every run is recorded in `ML.EXPERIMENT_RUNS`.

**Promotion is a recorded decision.** Approving the challenger moves the `CHAMPION` alias, writes a row to `MODEL_APPROVALS`, and re-scores the book. Reversing it is recorded the same way.

**Two PSI sources.** The Monitoring screen uses fixed-bin SQL PSI (`PSI_BINS`, `PSI_BY_MONTH`) so Sample and Live match. **Run drift check** returns the monitor's own PSI, which bins differently.

## KPIs

Rates are fractions in Snowflake and shown as percentages in the app. Portfolio figures are as of the 2026-09 statement month.

| KPI | Definition | Formula | Source | Screen | On the synthetic data |
|---|---|---|---|---|---|
| Active loans and balance | Loans on the 2026-09 statement not yet past their default month | `COUNT(*)`, `SUM(BALANCE)` | `APP.PORTFOLIO_ACTIVE` | Portfolio | 216,870 loans, $4,177,438,082.71 |
| 30+ DPD rate | Balance 30 or more days past due over total active balance | `SUM(BALANCE where DPD_BUCKET in 30-59, 60-89, 90+) / SUM(BALANCE)` | `APP.PORTFOLIO_ACTIVE` | Portfolio | — |
| Expected loss | Illustrative PD × LGD × EAD on the scored performing book | `SUM(PD × IFF(PRODUCT = 'AUTO', 0.45, 0.85) × BALANCE)`, champion scores | `APP.EXPECTED_LOSS` | Portfolio | — |
| Cumulative default rate by vintage | Loans that reached 90+ DPD by each month on book, over vintage loans | `SUM(N) OVER (PARTITION BY VINTAGE ORDER BY MOB) / LOANS` | `APP.VINTAGE_CURVES` | Portfolio | — |
| AUC, KS, Gini | Out-of-time discrimination | `roc_auc_score`; `max(TPR − FPR)`; `2 × AUC − 1` | `ML.MODEL_EVAL`, `ML.EXPERIMENT_RUNS` | Model workbench | V2 AUC 0.733 vs. V1 0.724; KS 0.336 vs. 0.329 (story 1) |
| Segment calibration | Mean predicted vs. observed default rate by file type, out of time | `mean(p)` vs. `mean(y)` per `FILE_TYPE` | `ML.MODEL_EVAL` (`oot.fairness`) | Model card | New-to-credit: V1 predicts 6.7% vs. 11.2% observed; V2 8.0% (story 2) |
| PSI | Population stability of a feature against the champion's training sample | `SUM((share − baseline_share) × LN(share / baseline_share))` over fixed bins | `APP.PSI_BY_MONTH` | Monitoring | Utilization crosses 0.25 in 2026-06 and reaches 0.34 in 2026-09 (story 1) |
| PD change | 3-month change in a performing account's default probability | `PD (2026-09) − PD_PREV (2026-06)`, accounts under 30 DPD over 6 months | `ML.SCORES`, `APP.EW_QUEUE` | Early warning | 81 of V1's and 85 of V2's top 150 risers are planted accounts (story 3) |

Dashes mean the value isn't a planted story; read it in the app. The drift alert threshold is 0.25 PSI.

## Build it with CoCo

Open the cloned repository in Cortex Code and work through these phases. Each ends with a check.

1. **Understand the pack.** "Walk me through `ML.TRAIN_MODELS` and `ML.SCORE_PORTFOLIO`: the feature views, the training spine, the out-of-time window, and which table each screen reads."
   Done when you can say which object backs each KPI above.
2. **Deploy it as-is.** Follow the README's Live mode steps, then: "Compare the Portfolio, Monitoring, and Model workbench numbers in Live mode with Sample mode."
   Done when the setup quick checks return 216,870 active loans and the utilization PSI series above.
3. **Map your data.** "Using the Map your data table in BUILD-GUIDE.md, create read-only views over my loan, borrower, bureau, and payment tables with the pack's column names, and list any column I'm missing."
   Done when the views return one row per loan per statement month and `TRAINING_SPINE` produces labeled rows.
4. **Adapt the model.** "Change the default label to our charge-off definition, add our bureau attributes to `LOAN_BEHAVIOR` as version 2, and train a challenger. Show me the feature DataFrames before registering anything."
   Done when the challenger is logged with out-of-time metrics and calibration by your segments.
5. **Tighten governance.** "Add LGD by product from our loss data, replace the file-type fairness check with our segment set, and split out an app role that can only write to the two action tables and promote models."
   Done when expected loss uses your LGD and the model card shows your segments.
6. **Validate.** Run the checks below before anyone relies on it.

## Map your data

| Pack table.column | Meaning | Your source | Notes |
|---|---|---|---|
| `LOANS.LOAN_ID`, `ACCOUNT_ID`, `BORROWER_ID`, `PRODUCT`, `ORIGINATION_MONTH` | Loan and vintage | | `PRODUCT` is `AUTO` or `PERSONAL`; drives LGD |
| `LOANS.LOAN_AMOUNT`, `TERM_MONTHS`, `APR`, `DTI`, `ORIGINATION_FICO` | Terms at origination | | Feed `LOAN_ATTRIBUTES` |
| `BORROWERS.FILE_TYPE`, `FULL_NAME`, `STATE` | Borrower attributes | | `FILE_TYPE` is `THICK`, `THIN`, or `NEW_TO_CREDIT`; used for segment checks |
| `BUREAU_SNAPSHOTS_MONTHLY.SNAPSHOT_MONTH`, `FICO`, `REVOLVING_UTILIZATION`, `INQUIRIES_6M`, `OPEN_TRADELINES`, `MONTHS_ON_BUREAU` | Monthly bureau refresh | | One row per loan per month; change tracking on |
| `PAYMENTS_MONTHLY.STATEMENT_MONTH`, `MONTHS_ON_BOOK`, `SCHEDULED_AMOUNT`, `PAID_AMOUNT`, `DAYS_PAST_DUE`, `BALANCE` | Monthly payment status | | Drives `MAX_DPD_6M`, `PAY_RATIO_3M`, DPD buckets |
| `DEFAULTS.LOAN_ID`, `DEFAULT_MONTH` | First month at 90+ DPD | | Match your default definition; sets the label |

## Validate

- **Reconcile.** Compare active balance, the 30+ DPD rate, and vintage default curves for one month with your risk reports before trusting the model outputs.
- **Re-check the model.** Confirm out-of-time AUC, calibration by decile, and segment results on your own holdout, and review the reason codes for a sample of queue accounts.
- **Check access.** The pack's single role owns every object, so before production give the app a separate role that reads only what it needs and writes only to `EW_ACTIONS` and `MODEL_APPROVALS`, plus promotion.
- **Review the limitations.** Read the README's Known limitations, especially that reason codes aren't adverse-action reasons and the fairness check isn't a fair-lending analysis.
