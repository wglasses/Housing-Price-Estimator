# Housing Pricing Estimator - Project Overview

## Purpose

Housing Pricing Estimator is a data product for exploring and forecasting U.S. housing market prices at the city and state level. It combines historical Redfin market data with machine learning forecasts to help users understand:

- where prices are rising or cooling,
- how individual cities compare within a state,
- how prices have changed over time, and
- what median sale prices may look like in upcoming months.

The core goal is decision support: turn raw housing market time-series data into an interactive, explainable forecasting experience for research, planning, and market monitoring.

## What We Are Offering as a Product

This project offers an end-to-end housing intelligence product with three major layers:

1. **Interactive visualization application**  
   A map-driven web app (D3-based) for navigating market trends, city details, and forecasts.

2. **Forecasting engine**  
   Multiple forecasting models (including a hybrid ensemble) that generate next-month through next-year city/state predictions.

3. **Data operations workflow**  
   Tools for refreshing Redfin source data, generating predictions, storing/deleting forecast runs, and exposing everything through API endpoints used by the UI.

In practical terms, the product lets a user move from "What is happening now?" to "What might happen next?" in a single interface.

## Visualization Experience (What Users See)

The `viz` app is an interactive U.S. map dashboard with supporting panels and modals.

### 1) U.S. and state drilldown map

- Starts at the U.S. level and allows state selection.
- Choropleth coloring communicates **YoY median sale price change**.
- Includes zoom, pan, and reset controls for deeper exploration.
- Uses selected forecast model output to color map regions for forecast months.

### 2) Month timeline with historical + forecast context

- A timeline slider lets users move month-by-month.
- Historical and predicted periods are visually distinguished.
- "Reset" returns timeline to latest month that has real Redfin data.

### 3) State city list panel

- Shows cities for the selected state.
- Supports sorting (for example, high-to-low prices).
- Provides quick ranking-oriented exploration inside each state.

### 4) City detail panel

- Displays selected city summary and key housing metrics.
- Shows current values and YoY context tied to the selected timeline month.

### 5) Price history modal

- Opens a historical median sale price chart for selected city or state.
- Supports lookback windows (including multi-year and max-style ranges).
- Lets users see trend shape and regime shifts before running forecasts.

### 6) Prediction management modal

- Users choose one or multiple future months (up to 12 months).
- Users choose one or multiple forecasting models in one run.
- Users control which model is displayed on the map when several predictions exist.
- Prevents duplicate prediction generation for same city/month/model.
- Supports cancelling in-progress generation and deleting saved predictions.

### 7) Statewide prediction mode

- If a state is selected without a specific city, the app can generate predictions for a synthetic **statewide** entity.
- Statewide series is built from monthly state-level medians and treated separately from city buckets so map coloring remains consistent with real-city data views.

## Forecasting and Modeling

The prediction engine in `viz/housing_pricing_estimator.py` supports multiple model families:

- **Hybrid Ensemble (default)**  
  Blends linear regression, random forest, extra trees, gradient boosting, and seasonal naive components.  
  Uses rolling validation performance to weight models dynamically.

- **DLinear**  
  Deep time-series model with monthly calendar encoders (available when dependencies are installed).

- **Linear Regression**

- **Random Forest**

- **XGBoost** (uses saved pipeline artifacts when available)

- **Seasonal Naive** baseline

### Forecast behavior

- Forecast horizon supports up to 12 future months in the UI workflow.
- Predictions include both:
  - predicted median sale price, and
  - predicted YoY median sale price change.
- Forecast outputs are clipped/sanitized for stability against extreme drift.
- Model aliases and metadata are normalized so API/UI can present user-friendly model labels.

## Data Pipeline and Inputs

Primary dataset:

- `redfin_monthly_data.csv` (city-level monthly housing metrics)

Prediction output artifact:

- `redfine_monthly_predictions.csv` (saved forecasts across runs/models/months)

### Feature engineering approach

The project constructs time-aware features for forecasting, including:

- temporal features (year/month and seasonal encoding),
- lagged price features (for recency and momentum),
- rolling statistics (means/volatility),
- city/state context normalization and schema cleanup.

Training and evaluation are designed for time series:

- temporal holdout splits,
- rolling/expanding validation,
- metrics such as MAE, RMSE, R^2, MAPE, and within-threshold error rates.

## Backend and API Capabilities

`viz/serve_viz.py` runs the local web product and API layer.

### Prediction APIs

- list existing predictions,
- fetch prediction rows for a specific city/state,
- return supported model options and default model,
- create prediction jobs (single or multi-model, single or multi-month),
- poll job status/progress,
- cancel active jobs,
- delete saved predictions.

### Redfin data refresh APIs

- check data freshness status,
- start background fetch/merge for newer Redfin data,
- poll fetch progress,
- cancel fetch jobs.

### Job orchestration

- Long-running prediction and data-refresh operations run as background jobs.
- APIs expose active/completed/failed/cancelled states.
- UI receives progress updates and current model context for smoother user feedback.

## End-to-End User Value

For users, this product provides:

- **Market monitoring:** See where prices are accelerating or decelerating geographically.
- **Trend intelligence:** Understand historical trajectories through timeline and chart tools.
- **Forecast insight:** Compare multiple model views for upcoming months.
- **Decision support:** Use both city-level and statewide prediction perspectives.
- **Operational flexibility:** Refresh source data and regenerate forecasts without leaving the app.

## Typical Workflow

1. Launch the app (`python viz/serve_viz.py --port 9000`).
2. Explore U.S. and state map YoY patterns.
3. Select a city (or statewide mode) and inspect details/history.
4. Open predictions, select months/models, and generate forecasts.
5. Set displayed model for map interpretation.
6. Revisit timeline to compare historical months vs forecast months.
7. Optionally refresh Redfin data and rerun forecasts.

## Project Scope Today

Current strengths:

- rich, interactive geographic + temporal visualization,
- multi-model prediction generation with persistence,
- conflict-safe prediction management,
- background job architecture for responsive UI interactions.

Planned/ongoing evolution (from current notes and roadmap ideas):

- broader model-comparison experiences,
- expanded trend/graph experiences in side panels,
- continued statewide forecasting improvements,
- extended horizon and interpretability enhancements.

## Summary

Housing Pricing Estimator is a full-stack housing analytics and forecasting platform. It unifies data ingestion, model execution, and interactive visualization so users can move seamlessly from historical market understanding to forward-looking price expectations.
