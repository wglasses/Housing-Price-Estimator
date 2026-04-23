In a command prompt opened in the main project directory:

- Create and activate a venv: `python -m venv .venv` then `.venv\Scripts\activate`
- Install dependencies: `pip install -r requirements.txt`

Then run the workflow you want:

- Predict next monthly/weekly median sale prices using DLinear: `python src/housing_pricing_estimator.py`
- Compute city summary and trend statistics: `python src/top_cities_analyzer.py` (writes `src/top_1000_cities_prices.csv`)
- Predict home price tier (higher/lower) using Random Forest: `python src/random_forest_classifier.py` (writes `src/random_forest_classifier.pkl`)
- Predict median sale price using XGBoost regressor: `python src/xgboost_regressor.py` (writes `src/xgboost_regressor.pkl`)
- Predict median sale price using Linear Regression: `python src/linear_regression_regressor.py` (writes `src/linear_regression_regressor.pkl`)

# To run the D3 website
In a command prompt in the main directory for this project run `py viz/serve_viz.py --port 9000`
Navigate to the URL provided in the console once the website has started to view the website

# To run housing_pricing_estimator.py

In a command prompt opened in the main project directory run `pip install -r requirements.txt`

**Takes ~10 minutes to create the docker build and about 10gbs of storage**
Then run `py src/housing_pricing_estimator.py`
