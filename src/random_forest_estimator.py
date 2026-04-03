#!/usr/bin/env python3

from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, cross_validate, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

# Paths
SCRIPT_DIR = Path(__file__).resolve().parent
DATA_PATH = SCRIPT_DIR / "redfin_monthly_data.csv"
MODEL_PATH = SCRIPT_DIR / "random_forest_model.pkl"

def load_and_preprocess_data():
    """Load Redfin data and prepare features for regression."""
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

    df = df.dropna().copy()
    df["year"] = df["period_begin"].dt.year
    df["month"] = df["period_begin"].dt.month

    feature_cols = ["year", "month", "city", "state_code", "median_list_price", "homes_sold", "new_listings"]
    X = df[feature_cols]
    y = df["median_sale_price"]

    return X, y

def build_pipeline():
    """Build preprocessing + Random Forest regression pipeline."""
    categorical_features = ["city", "state_code"]
    numeric_features = ["year", "month", "median_list_price", "homes_sold", "new_listings"]

    preprocess = ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore"), categorical_features),
            ("num", "passthrough", numeric_features),
        ]
    )

    model = RandomForestRegressor(
        n_estimators=300,
        random_state=42,
        n_jobs=-1,
    )

    return Pipeline([
        ("preprocess", preprocess),
        ("model", model),
    ])

def regression_accuracy(y_true, y_pred, tolerance=0.10):
    """Share of predictions within a tolerance band of the actual value."""
    nonzero_mask = y_true != 0
    relative_error = np.zeros(len(y_true), dtype=float)
    relative_error[nonzero_mask] = np.abs(y_true[nonzero_mask] - y_pred[nonzero_mask]) / np.abs(y_true[nonzero_mask])
    relative_error[~nonzero_mask] = np.abs(y_true[~nonzero_mask] - y_pred[~nonzero_mask])

    return float((relative_error <= tolerance).mean())

def train_and_evaluate(X, y):
    """Train with train/test split and evaluate with 5-fold cross-validation."""
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=42,
    )

    pipeline = build_pipeline()
    pipeline.fit(X_train, y_train)

    y_pred = pipeline.predict(X_test)
    mae = mean_absolute_error(y_test, y_pred)
    rmse = np.sqrt(mean_squared_error(y_test, y_pred))
    r2 = r2_score(y_test, y_pred)
    within_10pct = regression_accuracy(y_test.to_numpy(), y_pred, tolerance=0.10)

    print("Train/Test Evaluation:")
    print(f"  Train rows: {len(X_train):,}")
    print(f"  Test rows: {len(X_test):,}")
    print(f"  Mean Absolute Error (MAE): ${mae:,.2f}")
    print(f"  Root Mean Squared Error (RMSE): ${rmse:,.2f}")
    print(f"  R^2 Score: {r2:.4f}")
    print(f"  Accuracy within 10%: {within_10pct:.4f} ({within_10pct * 100:.2f}%)")
    print(f"  Average Actual Price: ${y_test.mean():,.2f}")
    print(f"  Average Predicted Price: ${y_pred.mean():,.2f}")

    print("\nSample Predictions (Actual vs Predicted):")
    for actual, predicted in zip(y_test.iloc[:10], y_pred[:10]):
        error = abs(actual - predicted)
        pct_error = (error / actual) * 100 if actual != 0 else 0
        print(
            f"  ${actual:,.0f} actual -> ${predicted:,.0f} predicted "
            f"(off by ${error:,.0f} / {pct_error:.1f}%)"
        )

    cv = KFold(n_splits=5, shuffle=True, random_state=42)
    cv_results = cross_validate(
        pipeline,
        X,
        y,
        cv=cv,
        scoring={
            "mae": "neg_mean_absolute_error",
            "rmse": "neg_root_mean_squared_error",
            "r2": "r2",
        },
        n_jobs=-1,
    )

    cv_mae_scores = -cv_results["test_mae"]
    cv_rmse_scores = -cv_results["test_rmse"]
    cv_r2_scores = cv_results["test_r2"]

    print("\n5-Fold Cross-Validation:")
    print(f"  Fold MAE: {np.array2string(cv_mae_scores, precision=2, separator=', ')}")
    print(f"  Fold RMSE: {np.array2string(cv_rmse_scores, precision=2, separator=', ')}")
    print(f"  Fold R^2: {np.array2string(cv_r2_scores, precision=4, separator=', ')}")
    print(f"  Mean MAE: ${cv_mae_scores.mean():,.2f}")
    print(f"  Mean RMSE: ${cv_rmse_scores.mean():,.2f}")
    print(f"  Mean R^2: {cv_r2_scores.mean():.4f}")

    return pipeline

def save_model(pipeline):
    """Save the trained regression pipeline."""
    joblib.dump({"pipeline": pipeline}, MODEL_PATH)
    print(f"\nModel saved to {MODEL_PATH}")


def load_model():
    """Load the trained regression pipeline."""
    data = joblib.load(MODEL_PATH)
    return data["pipeline"]


def predict_price(city, state_code, year, month, median_list_price, homes_sold, new_listings):
    """Predict median sale price using the trained regression model."""
    pipeline = load_model()
    features = pd.DataFrame([
        {
            "year": year,
            "month": month,
            "city": city,
            "state_code": state_code,
            "median_list_price": median_list_price,
            "homes_sold": homes_sold,
            "new_listings": new_listings,
        }
    ])

    return float(pipeline.predict(features)[0])

if __name__ == "__main__":
    X, y = load_and_preprocess_data()
    print("Random Forest Regression: Median Sale Price Prediction")
    print(f"Rows used: {len(X):,}\n")

    model_pipeline = train_and_evaluate(X, y)
    save_model(model_pipeline)

    example_prediction = predict_price("New York", "NY", 2023, 6, 500000, 100, 50)
    print(f"\nExample prediction for New York, NY in June 2023: ${example_prediction:,.2f}")