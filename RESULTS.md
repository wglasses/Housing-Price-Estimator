| Model         | Task                       | Holdout R2 | Holdout RMSE | Holdout MAE | Holdout MAPE | Within 10% |                 CV R2 | Notes                                     |
| ------------- | -------------------------- | ---------: | -----------: | ----------: | -----------: | ---------: | --------------------: | ----------------------------------------- |
| Random Forest | Next-month regression      |     0.9637 |    43,929.85 |   32,439.34 |        6.46% |     82.35% | 0.7218 (rolling mean) | 24 features (FULL_24)                     |
| XGBoost       | Regression (current setup) |     0.9404 |    56,552.15 |   42,934.52 |          n/a |        n/a |  0.8955 (5-fold mean) | 7 features                                |
| DLinear       | Time-series forecast       |        n/a |          n/a |         n/a |          n/a |        n/a |                   n/a | Outputs next month/week forecasts by city |

## Random Forest (raw output, trimmed)

```text
Random Forest Regression: Next-Month Median Sale Price Forecast
Rows used: 467

Temporal Holdout Evaluation (Train on earlier months, test on latest months):
	Train rows: 365
	Test rows: 102
	MAE: $32,439.34
	RMSE: $43,929.85
	R^2: 0.9637
	MAPE: 6.46%
	Accuracy within 10%: 0.8235 (82.35%)

Rolling Backtest (Expanding Window):
	Mean MAE: $50,095.58
	Mean RMSE: $68,254.80
	Mean R^2: 0.7218
	Mean MAPE: 13.62%
	Mean accuracy within 10%: 0.5167 (51.67%)
```

## XGBoost (raw output, trimmed)

```text
XGBoost Regressor: Housing Price Prediction
Rows used: 470
Price range: $54,880 - $825,000
Mean price: $363,245

Selected params: {'n_estimators': 250, 'max_depth': 3, 'learning_rate': 0.08, 'subsample': 0.9, 'colsample_bytree': 0.9} (mean CV R²: 0.7732)

Train/Test Evaluation:
	Train rows: 376
	Test rows: 94
	RMSE: $56,552.15
	MAE: $42,934.52
	R²: 0.9404

5-Fold Cross-Validation (R²):
	Mean R²: 0.8955
	Std dev: 0.1034
```

## DLinear (raw output, trimmed)

```text
Next month predicted median_sale_price by city:
				city prediction_date  predicted_median_sale_price
 Atlanta, GA      2026-02-01                    443919.06
	Mobile, AL      2026-02-01                    225854.78
New York, NY      2026-02-01                    825833.25

Next week predicted median_sale_price by city:
				city prediction_date  predicted_median_sale_price
 Atlanta, GA      2026-01-05                    384191.38
	Mobile, AL      2026-01-05                    236063.31
New York, NY      2026-01-05                    781587.38
```
