#!/usr/bin/env python3

from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

SCRIPT_DIR = Path(__file__).resolve().parent
DATA_PATH = SCRIPT_DIR / "redfin_monthly_data.csv"
MODEL_PATH = SCRIPT_DIR / "linear_regression_regressor.pkl"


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

    feature_cols = ["year", "month", "city", "state_code", "median_list_price", "homes_sold", "new_listings"]
    X = df[feature_cols].copy()
    y = df["median_sale_price"].copy()

    return X, y


def build_pipeline():
    """Build preprocessing + Linear Regression pipeline."""
    categorical_features = ["city", "state_code"]
    numeric_features = ["year", "month", "median_list_price", "homes_sold", "new_listings"]

    preprocess = ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore"), categorical_features),
            ("num", "passthrough", numeric_features),
        ]
    )

    model = LinearRegression()

    return Pipeline([
        ("preprocess", preprocess),
        ("model", model),
    ])


def summarize_coefficients(pipeline):
    """Return the largest coefficients by absolute value for quick inspection."""
    feature_names = pipeline.named_steps["preprocess"].get_feature_names_out()
    coefficients = pipeline.named_steps["model"].coef_

    coefficient_frame = pd.DataFrame({
        "feature": feature_names,
        "coefficient": coefficients,
    })
    coefficient_frame["abs_coefficient"] = coefficient_frame["coefficient"].abs()
    top_coefficients = coefficient_frame.sort_values("abs_coefficient", ascending=False).head(10)

    return top_coefficients[["feature", "coefficient"]]


def train_and_evaluate(X, y):
    """Train with time-based split, then evaluate with k-fold validation."""
    # Time-based split: 80% train, 20% test (chronological).
    split_idx = int(len(X) * 0.8)
    X_train, X_test = X[:split_idx], X[split_idx:]
    y_train, y_test = y[:split_idx], y[split_idx:]

    pipeline = build_pipeline()
    pipeline.fit(X_train, y_train)

    y_pred = pipeline.predict(X_test)

    rmse = np.sqrt(mean_squared_error(y_test, y_pred))
    mae = mean_absolute_error(y_test, y_pred)
    r2 = r2_score(y_test, y_pred)

    print("Train/Test Evaluation:")
    print(f"  Train rows: {len(X_train):,}")
    print(f"  Test rows: {len(X_test):,}")
    print(f"  RMSE: ${rmse:,.2f}")
    print(f"  MAE: ${mae:,.2f}")
    print(f"  R^2: {r2:.4f}")

    cv = KFold(n_splits=5, shuffle=False)
    cv_scores = cross_val_score(pipeline, X, y, cv=cv, scoring="r2", n_jobs=1)

    print("\n5-Fold Cross-Validation (R^2):")
    print(f"  Fold scores: {np.array2string(cv_scores, precision=4)}")
    print(f"  Mean R^2: {cv_scores.mean():.4f}")
    print(f"  Std dev: {cv_scores.std():.4f}")

    top_coefficients = summarize_coefficients(pipeline)
    print("\nTop coefficients by absolute magnitude:")
    print(top_coefficients.to_string(index=False, formatters={"coefficient": "{:,.2f}".format}))

    return pipeline, rmse, mae, r2, top_coefficients


def save_model(pipeline, top_coefficients):
    """Save trained regressor and metadata."""
    payload = {
        "pipeline": pipeline,
        "target_definition": "median_sale_price (regression)",
        "model_type": "linear_regression",
        "top_coefficients": top_coefficients.to_dict(orient="records"),
    }
    joblib.dump(payload, MODEL_PATH)
    print(f"\nSaved regressor to: {MODEL_PATH}")


if __name__ == "__main__":
    X, y = load_and_preprocess_data()
    print("Linear Regression Regressor: Housing Price Prediction")
    print(f"Rows used: {len(X):,}")
    print(f"Price range: ${y.min():,.0f} - ${y.max():,.0f}")
    print(f"Mean price: ${y.mean():,.0f}\n")

    model_pipeline, rmse, mae, r2, top_coefficients = train_and_evaluate(X, y)
    save_model(model_pipeline, top_coefficients)
