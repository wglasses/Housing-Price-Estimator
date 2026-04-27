DESCRIPTION
Housing Pricing Estimator is an interactive U.S. housing-market visualization and prediction tool. The project combines a D3.js map interface with a local Python API that loads Redfin monthly housing data, displays historical median sale price trends, and generates future median sale price predictions for selected cities or statewide aggregates.

The package supports multiple prediction models, including Hybrid Ensemble, DLinear, Linear Regression, Random Forest, XGBoost, and Seasonal Naive. It also includes data freshness checks so newer Redfin monthly data can be fetched when the local dataset is out of date.

Main user-facing features include an interactive U.S./state/city map view, a month timeline for historical and predicted months, a price history chart modal, and a prediction workflow that can generate one or more future months (up to 12 months) for selected cities.

INSTALLATION
1. Install Python 3.10+.
2. From the project root, install dependencies:
   pip install -r requirements.txt
3. Fetch the Redfin monthly dataset:
   python viz/fetch_monthly_redfin_data.py
   This downloads ~20 years of city-level median sale price data from Redfin's public data source into viz/data/redfin_monthly_data.csv.

EXECUTION
1. From the project root, start the local web server:
   python viz/serve_viz.py --port 9000
2. Open the printed local URL in a browser (typically http://localhost:9000).
3. Explore the interactive map, select a city or state, and generate price forecasts using multiple model options.
