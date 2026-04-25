#!/usr/bin/env python3

from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
from xgboost import XGBRegressor

# Paths
SCRIPT_DIR = Path(__file__).resolve().parent
DATA_PATH = SCRIPT_DIR / "redfin_monthly_data.csv"
MODEL_PATH = SCRIPT_DIR / "xgboost_regressor.pkl"

XGB_CANDIDATE_PARAMS = [
    {
        "n_estimators": 250,
        "max_depth": 3,
        "learning_rate": 0.08,
        "subsample": 0.9,
        "colsample_bytree": 0.9,
    },
    {
        "n_estimators": 400,
        "max_depth": 4,
        "learning_rate": 0.05,
        "subsample": 0.9,
        "colsample_bytree": 0.9,
    },
    {
        "n_estimators": 500,
        "max_depth": 5,
        "learning_rate": 0.04,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
    },
    {
        "n_estimators": 600,
        "max_depth": 4,
        "learning_rate": 0.03,
        "subsample": 0.9,
        "colsample_bytree": 0.8,
    },
]


def load_and_preprocess_data():
    """Load Redfin data and prepare features for price regression."""
    df = pd.read_csv(DATA_PATH)
    df.columns = [col.strip().lower() for col in df.columns]

    required_cols = [
        "period_begin",
        "city",
        "state_code",
        "median_sale_price",
        "median_list_price",
        "homes_sold",
        "new_listings",
    ]
    df = df[required_cols].copy()

    df["period_begin"] = pd.to_datetime(df["period_begin"], errors="coerce")
    numeric_cols = ["median_sale_price", "median_list_price", "homes_sold", "new_listings"]
    for col in numeric_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df.dropna()
    
    # Sort by date for time-based split.
    df = df.sort_values("period_begin").reset_index(drop=True)

    # Derive calendar features from period_begin.
    df["year"] = df["period_begin"].dt.year
    df["month"] = df["period_begin"].dt.month

    # Target: median_sale_price (regression, not classification).
    feature_cols = ["year", "month", "city", "state_code", "median_list_price", "homes_sold", "new_listings"]
    X = df[feature_cols].copy()
    y = df["median_sale_price"].copy()

    return X, y, df


def build_pipeline(model_params: dict | None = None):
    """Build preprocessing + XGBoost regression pipeline."""
    categorical_features = ["city", "state_code"]
    numeric_features = ["year", "month", "median_list_price", "homes_sold", "new_listings"]

    preprocess = ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore"), categorical_features),
            ("num", "passthrough", numeric_features),
        ]
    )

    params = {
        "n_estimators": 400,
        "max_depth": 4,
        "learning_rate": 0.05,
        "subsample": 0.9,
        "colsample_bytree": 0.9,
    }
    if model_params:
        params.update(model_params)

    model = XGBRegressor(
        n_estimators=params["n_estimators"],
        max_depth=params["max_depth"],
        learning_rate=params["learning_rate"],
        subsample=params["subsample"],
        colsample_bytree=params["colsample_bytree"],
        objective="reg:squarederror",
        random_state=42,
        tree_method="hist",
        n_jobs=-1,
    )

    return Pipeline([
        ("preprocess", preprocess),
        ("model", model),
    ])


def train_and_evaluate(X, y):
    """Train with time-based split, then evaluate with k-fold validation."""
    # Time-based split: 80% train, 20% test (chronological).
    split_idx = int(len(X) * 0.8)
    X_train, X_test = X[:split_idx], X[split_idx:]
    y_train, y_test = y[:split_idx], y[split_idx:]

    tune_cv = KFold(n_splits=5, shuffle=False)

    best_params = None
    best_score = float("-inf")

    print("Parameter search (train split, 5-fold R²):")
    for params in XGB_CANDIDATE_PARAMS:
        candidate_pipeline = build_pipeline(params)
        candidate_scores = cross_val_score(
            candidate_pipeline,
            X_train,
            y_train,
            cv=tune_cv,
            scoring="r2",
            n_jobs=1,
        )
        candidate_mean = float(candidate_scores.mean())
        print(f"  {params} -> {candidate_mean:.4f}")

        if candidate_mean > best_score:
            best_score = candidate_mean
            best_params = params

    print(f"\nSelected params: {best_params} (mean CV R²: {best_score:.4f})")

    pipeline = build_pipeline(best_params)
    pipeline.fit(X_train, y_train)

    y_pred = pipeline.predict(X_test)
    
    rmse = np.sqrt(mean_squared_error(y_test, y_pred))
    mae = mean_absolute_error(y_test, y_pred)
    r2 = r2_score(y_test, y_pred)

    print("\nTrain/Test Evaluation:")
    print(f"  Train rows: {len(X_train):,}")
    print(f"  Test rows: {len(X_test):,}")
    print(f"  RMSE: ${rmse:,.2f}")
    print(f"  MAE: ${mae:,.2f}")
    print(f"  R²: {r2:.4f}")

    cv = KFold(n_splits=5, shuffle=False)
    cv_scores = cross_val_score(pipeline, X, y, cv=cv, scoring="r2", n_jobs=1)

    print("\n5-Fold Cross-Validation (R²):")
    print(f"  Fold scores: {np.array2string(cv_scores, precision=4)}")
    print(f"  Mean R²: {cv_scores.mean():.4f}")
    print(f"  Std dev: {cv_scores.std():.4f}")

    return pipeline, rmse, mae, r2


def save_model(pipeline):
    """Save trained regressor and metadata."""
    payload = {
        "pipeline": pipeline,
        "target_definition": "median_sale_price (regression)",
    }
    joblib.dump(payload, MODEL_PATH)
    print(f"\nSaved regressor to: {MODEL_PATH}")


if __name__ == "__main__":
    X, y, df = load_and_preprocess_data()
    print("XGBoost Regressor: Housing Price Prediction")
    print(f"Rows used: {len(X):,}")
    print(f"Price range: ${y.min():,.0f} - ${y.max():,.0f}")
    print(f"Mean price: ${y.mean():,.0f}\n")

    model_pipeline, rmse, mae, r2 = train_and_evaluate(X, y)
    save_model(model_pipeline)
