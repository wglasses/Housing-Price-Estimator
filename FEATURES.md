# Feature Selection Guide

This document explains which features are currently used, which are rejected for now, and why.

## Modeling Goal

Predict next-month median sale price for each city/state:
- target_next_month_price = median_sale_price shifted by -1 month within each city/state.

## Feature Acceptance Rules

A feature is accepted when it passes these checks:
1. Available at prediction time.
2. Low leakage risk.
3. Improves or at least does not hurt rolling backtest performance.
4. Reasonable missingness and stable meaning over time.

A feature is rejected (for now) when it fails one or more checks above.

## Group A: Core Features Used in Production Model (BASE_16)

These are the features currently recommended for the project.

### A1. Time and Seasonal Context
- year
- month
- month_sin
- month_cos

Reason used:
- Captures seasonal housing cycles and long-run drift.

### A2. Geography
- city
- state_code

Reason used:
- Encodes local market differences; one-hot encoded with unknown handling.

### A3. Current Market Activity Signals
- median_list_price
- homes_sold
- new_listings

Reason used:
- Reflects current supply-demand conditions available at forecast time.

### A4. Historical Price Memory (Engineered)
- sale_price_lag_1
- sale_price_lag_3
- sale_price_lag_6
- sale_price_lag_12
- sale_price_roll_mean_3
- sale_price_roll_mean_6
- sale_price_roll_std_3

Reason used:
- Strong predictive signal for next-month pricing and local trend/volatility.

## Group B: Candidate Features Tested But Rejected for Final Model

Tested features:
- pending_sales
- inventory
- months_of_supply
- median_dom
- avg_sale_to_list
- sold_above_list
- price_drops
- off_market_in_two_weeks

Why rejected now:
- Single holdout may look similar or better on some metrics, but rolling backtest got worse overall.
- Full 24-feature model underperformed BASE_16 in out-of-time generalization.

Ablation summary:
- Best model by rolling backtest RMSE was BASE_16.
- FULL_24 had higher rolling RMSE and lower rolling R2.

Interpretation:
- These features are not "bad" in principle.
- In this dataset and sample size, they added instability/noise for time-generalization.

## Group C: Features Not Used Due to Leakage or Redundancy Risk

### C1. Direct Sale-Price Derivatives
- median_sale_price_mom
- median_sale_price_yoy

Reason not used:
- Can leak target-adjacent information or duplicate trend already captured via lags and rolling windows.

### C2. Large Family of MoM/YoY Derivatives
Examples:
- median_list_price_mom, median_list_price_yoy
- homes_sold_mom, homes_sold_yoy
- new_listings_mom, new_listings_yoy
- inventory_mom, inventory_yoy
- months_of_supply_mom, months_of_supply_yoy
- median_dom_mom, median_dom_yoy
- avg_sale_to_list_mom, avg_sale_to_list_yoy
- sold_above_list_mom, sold_above_list_yoy
- price_drops_mom, price_drops_yoy
- off_market_in_two_weeks_mom, off_market_in_two_weeks_yoy

Reason not used:
- High collinearity with base signals and engineered lags.
- Increases overfitting risk with limited rows.

## Group D: Metadata / Identifier Columns Not Used

- table_id
- region_type_id
- property_type_id
- parent_metro_region_metro_code
- last_updated

Reason not used:
- Administrative metadata or IDs; not causal market signals and can create spurious fit.

## Group E: Not Included in Current Scope (Can Be Revisited)

- property_type
- region_type
- is_seasonally_adjusted
- region
- state
- parent_metro_region
- period_end
- period_duration

Reason not used now:
- Scope simplification, potential redundancy, or weak incremental value in current experiments.

## Missing-Value Policy

Current policy in the estimator:
1. Drop rows only when key identity/target fields are missing:
- period_begin, city, state_code, median_sale_price
2. Keep rows with feature missingness and impute in pipeline:
- numeric: median imputer
- categorical: most_frequent imputer

## Final Recommendation for This Project

Use BASE_16 as the default model for reporting and reproducibility.

Optional next step:
- Keep feature ablation script and periodically retest candidate features as dataset size grows or if market regime changes.
