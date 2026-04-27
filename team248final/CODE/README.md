![Website overview](images/overview.jpg)

An interactive U.S. housing-market visualization and prediction tool. The project combines a D3.js map interface with a local Python API that loads Redfin monthly housing data, displays historical median sale price trends, and generates future median sale price predictions for selected cities or statewide aggregates.

We've left in previous prediction data generated as sample prediction data. Will be shown on the website as already made existing predictions for the cities and months they were previously made for.

## Website features

- Interactive U.S. state, county and city overlays.
- Month timeline for navigating historical, current and predicted months.
- Price history modal for charting median sale price over time.
- Prediction modal for generating predicted median home sale pricing for cities for one or more of the next 12 months.
- Multiple prediction models, including Hybrid Ensemble, DLinear, Linear Regression, Random Forest, XGBoost, and Seasonal Naive when their dependencies or saved model files are available.
- Redfin data freshness checks. So if the housing market data set being used it detected as being out of date, with the consent of the user the website will fetch the new data.

## Run the D3 Website

From the project root:

- `pip install -r requirements.txt`

- `python viz/serve_viz.py --port 9000`

Then open the URL shown in the console (for example, `http://localhost:9000`).

![State overview](images/state-overview.jpg)
![City overview](images/city-overview.jpg)
![Predictions overview](images/predictions-overview.jpg)
