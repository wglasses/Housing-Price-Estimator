## Summary

| Model | Task | Key test metric | CV metric |
|---|---|---|---|
| Random Forest | Classification (price tier) | Accuracy: 94.68% | Mean accuracy: 95.74% |
| XGBoost | Regression (median_sale_price) | R²: 0.9404, RMSE: $56,552.15, MAE: $42,934.52 | Mean R²: 0.8955 |
| DLinear | Time-series forecasting | Next-month and next-week city-level predictions (sample output recorded below) | RMSE/MAE/R² not yet printed by current script |

## Random Forest Output

```text
Random Forest Classifier: Home Price Tier Prediction
Rows used: 470
High-price threshold: $301,000.00

Train/Test Evaluation:
  Train rows: 376
  Test rows: 94
  Accuracy: 0.9468 (94.68%)

Classification report:
              precision    recall  f1-score   support

 Lower-Price       0.94      0.96      0.95        47
Higher-Price       0.96      0.94      0.95        47

    accuracy                           0.95        94
   macro avg       0.95      0.95      0.95        94
weighted avg       0.95      0.95      0.95        94

5-Fold Cross-Validation (Accuracy):
  Fold scores: [0.9787 0.9468 0.9574 0.9681 0.9362]
  Mean accuracy: 0.9574 (95.74%)
  Std dev: 0.0150
```

## XGBoost Regressor Output

```text
XGBoost Regressor: Housing Price Prediction
Rows used: 470
Price range: $54,880 - $825,000
Mean price: $363,245

Parameter search (train split, 5-fold R²):
  {'n_estimators': 250, 'max_depth': 3, 'learning_rate': 0.08, 'subsample': 0.9, 'colsample_bytree': 0.9} -> 0.7732
  {'n_estimators': 400, 'max_depth': 4, 'learning_rate': 0.05, 'subsample': 0.9, 'colsample_bytree': 0.9} -> 0.7488
  {'n_estimators': 500, 'max_depth': 5, 'learning_rate': 0.04, 'subsample': 0.85, 'colsample_bytree': 0.85} -> 0.7411
  {'n_estimators': 600, 'max_depth': 4, 'learning_rate': 0.03, 'subsample': 0.9, 'colsample_bytree': 0.8} -> 0.7496

Selected params: {'n_estimators': 250, 'max_depth': 3, 'learning_rate': 0.08, 'subsample': 0.9, 'colsample_bytree': 0.9} (mean CV R²: 0.7732)

Train/Test Evaluation:
  Train rows: 376
  Test rows: 94
  RMSE: $56,552.15
  MAE: $42,934.52
  R²: 0.9404

5-Fold Cross-Validation (R²):
  Fold scores: [0.689  0.9415 0.9535 0.9533 0.9404]
  Mean R²: 0.8955
  Std dev: 0.1034
```

## DLinear Output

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