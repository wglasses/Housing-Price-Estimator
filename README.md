# Housing Pricing Estimator

This project trains and evaluates housing price prediction models using Redfin city-level data.

## Run without Docker

From the project root:

- Create and activate a venv: `python -m venv .venv` then `.venv\Scripts\activate`
- Install dependencies: `pip install -r requirements.txt`

Then run the workflow you want:

- Predict next monthly/weekly median sale prices using DLinear:

    `python src/housing_pricing_estimator.py`

- Compute city summary and trend statistics: 

    `python src/top_cities_analyzer.py` (writes `src/top_1000_cities_prices.csv`)

- Predict home price tier (higher/lower) using Random Forest: 

    `python src/random_forest_classifier.py` (writes `src/random_forest_classifier.pkl`)

- Predict median sale price using XGBoost regressor:
    
    `python src/xgboost_regressor.py` (writes `src/xgboost_regressor.pkl`)

## Run with Docker

From the project root:

```bash
docker build --no-cache -t housing-pricing-estimator .
docker run --rm housing-pricing-estimator
```

Building Docker may take around 10 minutes and use significant disk space.

From the project root, install dependencies:

```bash
pip install -r requirements.txt
```

Run the forecasting model:

```bash
python src/random_forest_estimator.py
```

You can also run the DLinear script:

```bash
python src/housing_pricing_estimator.py
```

## Run with Docker

From the project root:

```bash
docker build --no-cache -t housing-pricing-estimator .
docker run --rm housing-pricing-estimator
```

Building Docker may take around 10 minutes and use significant disk space.

## Data Processing Steps (Random Forest Estimator)

The file src/random_forest_estimator.py performs the following data processing pipeline:

1. Load data
- Reads src/redfin_monthly_data.csv.

2. Normalize schema
- Converts all column names to lowercase and trims spaces.

3. Select required columns
- Keeps: period_begin, city, state_code, median_sale_price, median_list_price, homes_sold, new_listings.

4. Type conversion
- Converts period_begin to datetime.
- Converts price/listing/sales fields to numeric with coercion.

5. Remove unusable rows
- Drops rows with missing values in required fields.

6. Sort by entity and time
- Sorts by city, state_code, period_begin.

7. Build time features
- year, month
- month_sin, month_cos for seasonality encoding.

8. Build lag features by city/state
- sale_price_lag_1, sale_price_lag_3, sale_price_lag_6, sale_price_lag_12.

9. Build rolling features by city/state
- sale_price_roll_mean_3
- sale_price_roll_mean_6
- sale_price_roll_std_3.

10. Build target
- target_next_month_price = next month median_sale_price per city/state.

11. Final modeling dataset
- Drops rows where engineered features or target are missing.

12. Feature encoding
- OneHotEncoder for city and state_code.
- Numeric features are passed through.

13. Model training and validation
- Trains RandomForestRegressor.
- Uses temporal holdout (earlier months for train, latest months for test).
- Uses rolling expanding-window backtest for time-aware validation.

14. Metrics reported
- MAE, RMSE, R^2, MAPE, and percent of predictions within 10% error.

15. Model artifact
- Saves trained pipeline to src/random_forest_model.pkl.

## Current Modeling Features

The Random Forest model currently uses:

- year
- month
- month_sin
- month_cos
- city
- state_code
- median_list_price
- homes_sold
- new_listings
- sale_price_lag_1
- sale_price_lag_3
- sale_price_lag_6
- sale_price_lag_12
- sale_price_roll_mean_3
- sale_price_roll_mean_6
- sale_price_roll_std_3
