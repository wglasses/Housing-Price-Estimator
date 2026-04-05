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

