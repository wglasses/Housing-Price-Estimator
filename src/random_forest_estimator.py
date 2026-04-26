#!/usr/bin/env python3

import os
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

# Paths
SCRIPT_DIR = Path(__file__).resolve().parent
DATA_PATH = SCRIPT_DIR / "redfin_monthly_data.csv"
MODEL_PATH = SCRIPT_DIR / "random_forest_model.pkl"


def load_and_preprocess_data():
    """Load Redfin data and build next-month forecasting features."""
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
        "pending_sales",
        "inventory",
        "months_of_supply",
        "median_dom",
        "avg_sale_to_list",
        "sold_above_list",
        "price_drops",
        "off_market_in_two_weeks",
    ]
    df = df[required_cols].copy()

    df["period_begin"] = pd.to_datetime(df["period_begin"], errors="coerce")
    numeric_cols = [
        "median_sale_price",
        "median_list_price",
        "homes_sold",
        "new_listings",
        "pending_sales",
        "inventory",
        "months_of_supply",
        "median_dom",
        "avg_sale_to_list",
        "sold_above_list",
        "price_drops",
        "off_market_in_two_weeks",
    ]
    for col in numeric_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    # Only drop rows where key identity/target fields are missing.
    # Other feature missingness is handled by imputers in the model pipeline.
    df = df.dropna(subset=["period_begin", "city", "state_code", "median_sale_price"]).copy()
    df = df.sort_values(["city", "state_code", "period_begin"]).reset_index(drop=True)

    city_group = df.groupby(["city", "state_code"], sort=False)

    # Temporal features
    df["year"] = df["period_begin"].dt.year
    df["month"] = df["period_begin"].dt.month
    df["month_sin"] = np.sin(2 * np.pi * df["month"] / 12.0)
    df["month_cos"] = np.cos(2 * np.pi * df["month"] / 12.0)

    # Lag and rolling features from known historical sale prices.
    for lag in [1, 3, 6, 12]:
        df[f"sale_price_lag_{lag}"] = city_group["median_sale_price"].shift(lag)

    df["sale_price_roll_mean_3"] = (
        city_group["median_sale_price"]
        .rolling(window=3, min_periods=3)
        .mean()
        .reset_index(level=[0, 1], drop=True)
    )
    df["sale_price_roll_mean_6"] = (
        city_group["median_sale_price"]
        .rolling(window=6, min_periods=6)
        .mean()
        .reset_index(level=[0, 1], drop=True)
    )
    df["sale_price_roll_std_3"] = (
        city_group["median_sale_price"]
        .rolling(window=3, min_periods=3)
        .std()
        .reset_index(level=[0, 1], drop=True)
    )

    # Predict next month's price from current/past information.
    df["target_next_month_price"] = city_group["median_sale_price"].shift(-1)

    feature_cols = [
        "year",
        "month",
        "month_sin",
        "month_cos",
        "city",
        "state_code",
        "median_list_price",
        "homes_sold",
        "new_listings",
        "pending_sales",
        "inventory",
        "months_of_supply",
        "median_dom",
        "avg_sale_to_list",
        "sold_above_list",
        "price_drops",
        "off_market_in_two_weeks",
        "sale_price_lag_1",
        "sale_price_lag_3",
        "sale_price_lag_6",
        "sale_price_lag_12",
        "sale_price_roll_mean_3",
        "sale_price_roll_mean_6",
        "sale_price_roll_std_3",
    ]

    model_df = df.dropna(subset=["target_next_month_price"]).copy()

    y = model_df["target_next_month_price"]
    meta = model_df[["period_begin", "city", "state_code"]]

    X = model_df[feature_cols]

    return X, y, meta, feature_cols

def build_pipeline():
    """Build preprocessing + Random Forest regression pipeline."""
    categorical_features = ["city", "state_code"]
    numeric_features = [
        "year",
        "month",
        "month_sin",
        "month_cos",
        "median_list_price",
        "homes_sold",
        "new_listings",
        "pending_sales",
        "inventory",
        "months_of_supply",
        "median_dom",
        "avg_sale_to_list",
        "sold_above_list",
        "price_drops",
        "off_market_in_two_weeks",
        "sale_price_lag_1",
        "sale_price_lag_3",
        "sale_price_lag_6",
        "sale_price_lag_12",
        "sale_price_roll_mean_3",
        "sale_price_roll_mean_6",
        "sale_price_roll_std_3",
    ]

    cat_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(handle_unknown="ignore")),
        ]
    )
    num_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
        ]
    )

    preprocess = ColumnTransformer(
        transformers=[
            ("cat", cat_pipeline, categorical_features),
            ("num", num_pipeline, numeric_features),
        ]
    )

    model = RandomForestRegressor(
        n_estimators=300,
        random_state=42,
        n_jobs=1,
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


def mape(y_true, y_pred):
    """Mean absolute percentage error in percent."""
    y_true = np.asarray(y_true)
    y_pred = np.asarray(y_pred)
    mask = y_true != 0
    if not mask.any():
        return 0.0

    return float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100.0)


def split_train_test_by_time(X, y, meta, test_fraction=0.2):
    """Create temporal holdout split using the most recent months as test."""
    unique_months = np.sort(meta["period_begin"].dt.to_period("M").astype(str).unique())
    if len(unique_months) < 6:
        raise ValueError("Need at least 6 unique months for temporal split.")

    split_idx = max(1, int(len(unique_months) * (1 - test_fraction)))
    train_months = set(unique_months[:split_idx])
    test_months = set(unique_months[split_idx:])

    month_key = meta["period_begin"].dt.to_period("M").astype(str)
    train_mask = month_key.isin(train_months)
    test_mask = month_key.isin(test_months)

    return (
        X.loc[train_mask],
        X.loc[test_mask],
        y.loc[train_mask],
        y.loc[test_mask],
        unique_months,
    )


def evaluate_predictions(y_true, y_pred):
    """Compute a common set of regression metrics."""
    mae = mean_absolute_error(y_true, y_pred)
    rmse = np.sqrt(mean_squared_error(y_true, y_pred))
    r2 = r2_score(y_true, y_pred)
    pct_within_10 = regression_accuracy(np.asarray(y_true), np.asarray(y_pred), tolerance=0.10)
    mape_val = mape(y_true, y_pred)

    return {
        "mae": mae,
        "rmse": rmse,
        "r2": r2,
        "within_10pct": pct_within_10,
        "mape": mape_val,
    }


def rolling_backtest(X, y, meta, n_splits=5):
    """Expanding-window rolling backtest over monthly time blocks."""
    months = np.sort(meta["period_begin"].dt.to_period("M").astype(str).unique())
    fold_block = max(1, len(months) // (n_splits + 1))
    fold_results = []

    for fold in range(1, n_splits + 1):
        train_end = fold * fold_block
        test_end = min(train_end + fold_block, len(months))
        if train_end >= len(months) or test_end <= train_end:
            break

        train_months = set(months[:train_end])
        test_months = set(months[train_end:test_end])
        month_key = meta["period_begin"].dt.to_period("M").astype(str)

        train_mask = month_key.isin(train_months)
        test_mask = month_key.isin(test_months)

        if train_mask.sum() == 0 or test_mask.sum() == 0:
            continue

        model = build_pipeline()
        model.fit(X.loc[train_mask], y.loc[train_mask])
        fold_pred = model.predict(X.loc[test_mask])
        metrics = evaluate_predictions(y.loc[test_mask], fold_pred)
        metrics["fold"] = fold
        metrics["train_rows"] = int(train_mask.sum())
        metrics["test_rows"] = int(test_mask.sum())
        fold_results.append(metrics)

    return pd.DataFrame(fold_results)


def train_and_evaluate(X, y, meta):
    """Train with temporal holdout and evaluate with rolling backtest."""
    X_train, X_test, y_train, y_test, unique_months = split_train_test_by_time(X, y, meta)

    pipeline = build_pipeline()
    pipeline.fit(X_train, y_train)

    y_pred = pipeline.predict(X_test)
    holdout_metrics = evaluate_predictions(y_test, y_pred)

    print("Temporal Holdout Evaluation (Train on earlier months, test on latest months):")
    print(f"  Unique months: {len(unique_months)}")
    print(f"  Train rows: {len(X_train):,}")
    print(f"  Test rows: {len(X_test):,}")
    print(f"  MAE: ${holdout_metrics['mae']:,.2f}")
    print(f"  RMSE: ${holdout_metrics['rmse']:,.2f}")
    print(f"  R^2: {holdout_metrics['r2']:.4f}")
    print(f"  MAPE: {holdout_metrics['mape']:.2f}%")
    print(
        "  Accuracy within 10%: "
        f"{holdout_metrics['within_10pct']:.4f} ({holdout_metrics['within_10pct'] * 100:.2f}%)"
    )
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

    backtest_df = rolling_backtest(X, y, meta, n_splits=5)
    if not backtest_df.empty:
        print("\nRolling Backtest (Expanding Window):")
        print(
            "  Fold MAE: "
            f"{np.array2string(backtest_df['mae'].to_numpy(), precision=2, separator=', ')}"
        )
        print(
            "  Fold RMSE: "
            f"{np.array2string(backtest_df['rmse'].to_numpy(), precision=2, separator=', ')}"
        )
        print(
            "  Fold R^2: "
            f"{np.array2string(backtest_df['r2'].to_numpy(), precision=4, separator=', ')}"
        )
        print(
            "  Fold MAPE: "
            f"{np.array2string(backtest_df['mape'].to_numpy(), precision=2, separator=', ')}"
        )
        print(f"  Mean MAE: ${backtest_df['mae'].mean():,.2f}")
        print(f"  Mean RMSE: ${backtest_df['rmse'].mean():,.2f}")
        print(f"  Mean R^2: {backtest_df['r2'].mean():.4f}")
        print(f"  Mean MAPE: {backtest_df['mape'].mean():.2f}%")
        print(
            "  Mean accuracy within 10%: "
            f"{backtest_df['within_10pct'].mean():.4f} "
            f"({backtest_df['within_10pct'].mean() * 100:.2f}%)"
        )
    else:
        print("\nRolling Backtest: insufficient monthly windows to compute folds.")

    return pipeline

def save_model(pipeline):
    """Save the trained regression pipeline."""
    temp_path = MODEL_PATH.with_suffix(".tmp.pkl")
    joblib.dump({"pipeline": pipeline}, temp_path)
    os.replace(temp_path, MODEL_PATH)
    print(f"\nModel saved to {MODEL_PATH}")


def load_model():
    """Load the trained regression pipeline."""
    data = joblib.load(MODEL_PATH)
    return data["pipeline"]


def predict_next_month_price(feature_row):
    """Predict next month's median sale price from a full engineered feature row."""
    pipeline = load_model()
    features = pd.DataFrame([feature_row])

    return float(pipeline.predict(features)[0])


if __name__ == "__main__":
    X, y, meta, feature_cols = load_and_preprocess_data()
    print("Random Forest Regression: Next-Month Median Sale Price Forecast")
    print(f"Rows used: {len(X):,}\n")
    print(f"Features used ({len(feature_cols)}): {', '.join(feature_cols)}\n")

    model_pipeline = train_and_evaluate(X, y, meta)
    save_model(model_pipeline)
