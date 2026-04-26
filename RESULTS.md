## Evaluation method

We evaluate next-month median sale price forecasting with a temporal holdout and rolling backtest on the Redfin monthly city dataset.

- Dataset scope: city-level `Single Family Residential` monthly observations from `viz/data/redfin_monthly_data.csv`
- Target: next-month `median_sale_price`
- Temporal holdout: train on earlier months, test on the latest months
- Regression metrics: `R^2`, `RMSE`, `MAE`, `MAPE`
- Practical accuracy metric: percent of predictions within 10% of the actual price
- UI-visible forecast examples: local API calls for all 6 selectable models across 5 large cities

March 2026 is not included in the API forecast tables below because the latest available Redfin month in this repo is `2026-03-01`, and the API only generates future prediction months.

## Model comparison summary

The strongest fully aligned supervised model in this branch is Random Forest. XGBoost is now evaluated on the same next-month target, feature set, and temporal split, which makes the comparison fair.

| Model | Type | Holdout R^2 | Holdout RMSE | Holdout MAE | Holdout MAPE | Within 10% | Rolling / CV summary | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Random Forest | Next-month regression | 0.9637 | 43,929.85 | 32,439.34 | 6.46% | 82.35% | 0.7218 rolling mean `R^2` | Best holdout accuracy in the aligned regression setup |
| XGBoost | Next-month regression | 0.9616 | 45,175.27 | 33,206.21 | 6.61% | 80.39% | 0.7298 rolling mean `R^2` | Improved and aligned with RF, but still trails RF on holdout accuracy |
| Hybrid Ensemble | UI forecast option | n/a | n/a | n/a | n/a | n/a | n/a | Included in API forecast comparisons below |
| DLinear | UI forecast option | n/a | n/a | n/a | n/a | n/a | n/a | Included in API forecast comparisons below |
| Linear Regression | UI forecast option | n/a | n/a | n/a | n/a | n/a | n/a | Included in API forecast comparisons below |
| Seasonal Naive | Baseline UI forecast option | n/a | n/a | n/a | n/a | n/a | n/a | Included in API forecast comparisons below |

## Multi-city API forecast comparison

Local API run date: 2026-04-26

Cities covered:
- Austin, TX
- New York, NY
- Los Angeles, CA
- Chicago, IL
- Houston, TX

Each table below was generated through the local prediction API using the same forecast window: April 2026 through August 2026.

### Austin, TX

| Model | 2026-04 | 2026-05 | 2026-06 | 2026-07 | 2026-08 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hybrid Ensemble | 593,356.71 | 597,774.62 | 603,488.21 | 601,147.66 | 595,903.27 |
| DLinear | 585,447.12 | 587,838.62 | 588,580.75 | 587,558.06 | 583,733.31 |
| Linear Regression | 567,084.63 | 570,590.13 | 576,107.63 | 577,585.74 | 559,035.89 |
| Random Forest | 592,477.29 | 597,033.75 | 602,091.54 | 609,015.71 | 611,223.25 |
| XGBoost | 595,654.56 | 605,187.31 | 608,035.06 | 614,936.38 | 607,514.31 |
| Seasonal Naive | 605,000.00 | 599,000.00 | 605,000.00 | 600,000.00 | 600,000.00 |

### New York, NY

| Model | 2026-04 | 2026-05 | 2026-06 | 2026-07 | 2026-08 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hybrid Ensemble | 805,142.70 | 809,445.90 | 815,590.14 | 810,464.09 | 813,701.57 |
| DLinear | 824,033.62 | 828,065.50 | 830,538.81 | 830,775.25 | 832,290.62 |
| Linear Regression | 814,034.33 | 818,841.68 | 824,157.86 | 815,810.27 | 815,432.84 |
| Random Forest | 724,804.67 | 722,249.00 | 720,885.33 | 715,678.33 | 715,042.67 |
| XGBoost | 720,205.50 | 727,269.06 | 721,977.44 | 711,880.69 | 717,572.56 |
| Seasonal Naive | 792,000.00 | 795,000.00 | 820,000.00 | 812,500.00 | 825,000.00 |

### Los Angeles, CA

| Model | 2026-04 | 2026-05 | 2026-06 | 2026-07 | 2026-08 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hybrid Ensemble | 1,243,472.51 | 1,249,215.45 | 1,273,937.06 | 1,256,974.18 | 1,230,684.75 |
| DLinear | 1,251,032.50 | 1,260,424.50 | 1,262,725.75 | 1,260,495.38 | 1,254,555.75 |
| Linear Regression | 1,199,033.37 | 1,229,029.99 | 1,246,863.92 | 1,249,852.61 | 1,210,871.78 |
| Random Forest | 737,294.67 | 738,709.33 | 739,072.67 | 737,566.00 | 737,162.67 |
| XGBoost | 749,592.44 | 756,394.56 | 754,766.62 | 741,450.06 | 748,566.56 |
| Seasonal Naive | 1,250,000.00 | 1,220,000.00 | 1,310,000.00 | 1,265,500.00 | 1,225,000.00 |

### Chicago, IL

| Model | 2026-04 | 2026-05 | 2026-06 | 2026-07 | 2026-08 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hybrid Ensemble | 344,790.88 | 347,897.56 | 359,582.16 | 353,176.59 | 356,049.48 |
| DLinear | 348,492.38 | 352,642.50 | 355,915.50 | 355,020.22 | 353,704.09 |
| Linear Regression | 346,107.84 | 354,626.78 | 365,926.74 | 367,696.08 | 362,628.28 |
| Random Forest | 461,300.13 | 470,287.20 | 476,803.54 | 478,444.26 | 481,340.91 |
| XGBoost | 492,664.00 | 509,694.62 | 514,228.75 | 511,719.06 | 505,956.62 |
| Seasonal Naive | 350,000.00 | 350,000.00 | 368,500.00 | 350,000.00 | 365,000.00 |

### Houston, TX

| Model | 2026-04 | 2026-05 | 2026-06 | 2026-07 | 2026-08 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hybrid Ensemble | 369,223.49 | 371,848.32 | 373,795.67 | 371,550.09 | 363,225.93 |
| DLinear | 366,297.06 | 368,538.53 | 369,125.66 | 368,205.38 | 368,370.31 |
| Linear Regression | 361,645.21 | 367,881.67 | 377,891.64 | 375,979.10 | 377,426.76 |
| Random Forest | 419,662.28 | 418,818.06 | 420,371.94 | 422,451.75 | 423,153.57 |
| XGBoost | 464,264.25 | 470,270.34 | 479,009.84 | 475,256.28 | 467,834.19 |
| Seasonal Naive | 360,634.00 | 360,000.00 | 389,999.50 | 365,000.00 | 373,375.00 |

## Observations

- Random Forest is still the best aligned next-month regression model on the holdout split, with the strongest within-10% accuracy and slightly better error metrics than XGBoost.
- XGBoost is now evaluated fairly against Random Forest on the same forecasting target and feature set. Its holdout accuracy improved substantially versus the old setup, but it still finishes behind Random Forest.
- The UI exposes 6 model choices, so the API comparison includes all 6 even though only Random Forest and XGBoost currently have the fully aligned regression evaluation summary above.
- The multi-city forecast tables show that model behavior varies by market. In Austin the tree models cluster fairly closely, while in New York and Los Angeles the Random Forest and XGBoost saved-model forecasts are materially lower than DLinear, hybrid ensemble, and seasonal naive outputs.
- Chicago and Houston show the opposite pattern: Random Forest and especially XGBoost forecast noticeably higher values than the simpler baselines and the time-series style outputs.
- These differences suggest the report should compare not only aggregate metrics but also qualitative behavior across multiple city markets, because different model families extrapolate recent trends very differently.
