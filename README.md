# To run without using Docker

In a command prompt opened in the main project directory:

- Create and activate a venv: `python -m venv .venv` then `.venv\Scripts\activate`
- Install dependencies: `pip install -r requirements.txt`

Then run the workflow you want:

- Predict next monthly/weekly median sale prices using DLinear: `python src/housing_pricing_estimator.py`
- Compute city summary and trend statistics: `python src/top_cities_analyzer.py` (writes `src/top_1000_cities_prices.csv`)
- Predict home price tier (higher/lower) using Random Forest: `python src/random_forest_classifier.py` (writes `src/random_forest_classifier.pkl`)
- Predict median sale price using XGBoost regressor: `python src/xgboost_regressor.py` (writes `src/xgboost_regressor.pkl`)
- Predict median sale price using Linear Regression: `python src/linear_regression_regressor.py` (writes `src/linear_regression_regressor.pkl`)

# To run with Docker

In a command prompt opened in the main project directory run `docker build --no-cache -t housing-pricing-estimator .`

Once complete run `docker run --rm housing-pricing-estimator`

**Takes ~10 minutes to create the docker build and about 10gbs of storage**
