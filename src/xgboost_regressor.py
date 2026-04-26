#!/usr/bin/env python3

import os
from pathlib import Path

import joblib
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.metrics import make_scorer
from sklearn.model_selection import KFold, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
from xgboost import XGBRegressor

from random_forest_estimator import (
    evaluate_predictions,
    load_and_preprocess_data,
    regression_accuracy,
    split_train_test_by_time,
)

# Paths
SCRIPT_DIR = Path(__file__).resolve().parent
MODEL_PATH = SCRIPT_DIR / "xgboost_regressor.pkl"

XGB_CANDIDATE_PARAMS = [
    {
        "n_estimators": 200,
        "max_depth": 3,
        "learning_rate": 0.05,
        "subsample": 0.9,
        "colsample_bytree": 0.85,
        "min_child_weight": 1,
        "reg_alpha": 0.0,
        "reg_lambda": 1.0,
    },
    {
        "n_estimators": 300,
        "max_depth": 2,
        "learning_rate": 0.08,
        "subsample": 0.9,
        "colsample_bytree": 1.0,
        "min_child_weight": 1,
        "reg_alpha": 0.0,
        "reg_lambda": 1.0,
    },
    {
        "n_estimators": 300,
        "max_depth": 3,
        "learning_rate": 0.05,
        "subsample": 0.8,
        "colsample_bytree": 1.0,
        "min_child_weight": 1,
        "reg_alpha": 0.0,
        "reg_lambda": 1.0,
    },
    {
        "n_estimators": 300,
        "max_depth": 4,
        "learning_rate": 0.05,
        "subsample": 0.9,
        "colsample_bytree": 0.9,
        "min_child_weight": 2,
        "reg_alpha": 0.0,
        "reg_lambda": 1.0,
    },
    {
        "n_estimators": 400,
        "max_depth": 4,
        "learning_rate": 0.03,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "min_child_weight": 3,
        "reg_alpha": 0.0,
        "reg_lambda": 1.5,
    },
    {
        "n_estimators": 500,
        "max_depth": 5,
        "learning_rate": 0.03,
        "subsample": 0.9,
        "colsample_bytree": 0.8,
        "min_child_weight": 3,
        "reg_alpha": 0.05,
        "reg_lambda": 2.0,
    },
    {
        "n_estimators": 650,
        "max_depth": 4,
        "learning_rate": 0.02,
        "subsample": 0.95,
        "colsample_bytree": 0.85,
        "min_child_weight": 2,
        "reg_alpha": 0.0,
        "reg_lambda": 2.0,
    },
]


def build_pipeline(model_params: dict | None = None):
    """Build preprocessing + XGBoost regression pipeline."""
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

    params = {
        "n_estimators": 300,
        "max_depth": 4,
        "learning_rate": 0.05,
        "subsample": 0.9,
        "colsample_bytree": 0.9,
        "min_child_weight": 2,
        "reg_alpha": 0.0,
        "reg_lambda": 1.0,
    }
    if model_params:
        params.update(model_params)

    model = XGBRegressor(
        n_estimators=params["n_estimators"],
        max_depth=params["max_depth"],
        learning_rate=params["learning_rate"],
        subsample=params["subsample"],
        colsample_bytree=params["colsample_bytree"],
        min_child_weight=params["min_child_weight"],
        reg_alpha=params["reg_alpha"],
        reg_lambda=params["reg_lambda"],
        objective="reg:squarederror",
        random_state=42,
        tree_method="hist",
        n_jobs=1,
    )

    return Pipeline(
        [
            ("preprocess", preprocess),
            ("model", model),
        ]
    )


def rolling_backtest_xgboost(X, y, meta, params, n_splits=5):
    """Expanding-window rolling backtest using the XGBoost pipeline."""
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

        model = build_pipeline(params)
        model.fit(X.loc[train_mask], y.loc[train_mask])
        fold_pred = model.predict(X.loc[test_mask])
        metrics = evaluate_predictions(y.loc[test_mask], fold_pred)
        metrics["fold"] = fold
        metrics["train_rows"] = int(train_mask.sum())
        metrics["test_rows"] = int(test_mask.sum())
        fold_results.append(metrics)

    return fold_results


def train_and_evaluate(X, y, meta):
    """Train with temporal holdout, tune on the train split, and report aligned metrics."""
    X_train, X_test, y_train, y_test, unique_months = split_train_test_by_time(X, y, meta)

    tune_cv = KFold(n_splits=5, shuffle=False)
    accuracy_scorer = make_scorer(regression_accuracy, greater_is_better=True)

    best_params = None
    best_score = float("-inf")
    best_r2 = float("-inf")

    print("Parameter search (train split, 5-fold CV accuracy within 10%):")
    for params in XGB_CANDIDATE_PARAMS:
        candidate_pipeline = build_pipeline(params)
        candidate_accuracy_scores = cross_val_score(
            candidate_pipeline,
            X_train,
            y_train,
            cv=tune_cv,
            scoring=accuracy_scorer,
            n_jobs=1,
        )
        candidate_r2_scores = cross_val_score(
            candidate_pipeline,
            X_train,
            y_train,
            cv=tune_cv,
            scoring="r2",
            n_jobs=1,
        )
        candidate_mean = float(candidate_accuracy_scores.mean())
        candidate_r2_mean = float(candidate_r2_scores.mean())
        print(f"  {params} -> accuracy {candidate_mean:.4f}, mean R^2 {candidate_r2_mean:.4f}")

        if candidate_mean > best_score or (
            np.isclose(candidate_mean, best_score) and candidate_r2_mean > best_r2
        ):
            best_score = candidate_mean
            best_r2 = candidate_r2_mean
            best_params = params

    print(
        "\nSelected params: "
        f"{best_params} (mean CV accuracy within 10%: {best_score:.4f}, mean CV R^2: {best_r2:.4f})"
    )

    pipeline = build_pipeline(best_params)
    pipeline.fit(X_train, y_train)

    y_pred = pipeline.predict(X_test)
    holdout_metrics = evaluate_predictions(y_test, y_pred)

    print("\nTemporal Holdout Evaluation (Train on earlier months, test on latest months):")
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

    backtest_rows = rolling_backtest_xgboost(X, y, meta, best_params, n_splits=5)
    if backtest_rows:
        backtest_mae = np.asarray([row["mae"] for row in backtest_rows], dtype=float)
        backtest_rmse = np.asarray([row["rmse"] for row in backtest_rows], dtype=float)
        backtest_r2 = np.asarray([row["r2"] for row in backtest_rows], dtype=float)
        backtest_mape = np.asarray([row["mape"] for row in backtest_rows], dtype=float)
        backtest_accuracy = np.asarray([row["within_10pct"] for row in backtest_rows], dtype=float)
        print("\nRolling Backtest (Expanding Window):")
        print(
            "  Fold MAE: "
            f"{np.array2string(backtest_mae, precision=2, separator=', ')}"
        )
        print(
            "  Fold RMSE: "
            f"{np.array2string(backtest_rmse, precision=2, separator=', ')}"
        )
        print(
            "  Fold R^2: "
            f"{np.array2string(backtest_r2, precision=4, separator=', ')}"
        )
        print(
            "  Fold MAPE: "
            f"{np.array2string(backtest_mape, precision=2, separator=', ')}"
        )
        print(f"  Mean MAE: ${backtest_mae.mean():,.2f}")
        print(f"  Mean RMSE: ${backtest_rmse.mean():,.2f}")
        print(f"  Mean R^2: {backtest_r2.mean():.4f}")
        print(f"  Mean MAPE: {backtest_mape.mean():.2f}%")
        print(
            "  Mean accuracy within 10%: "
            f"{backtest_accuracy.mean():.4f} "
            f"({backtest_accuracy.mean() * 100:.2f}%)"
        )
    else:
        print("\nRolling Backtest: insufficient monthly windows to compute folds.")

    return pipeline, holdout_metrics, best_params


def save_model(pipeline, selected_params):
    """Save trained regressor and metadata."""
    temp_path = MODEL_PATH.with_suffix(".tmp.pkl")
    payload = {
        "pipeline": pipeline,
        "target_definition": "target_next_month_price (next-month median sale price regression)",
        "selected_params": selected_params,
    }
    joblib.dump(payload, temp_path)
    os.replace(temp_path, MODEL_PATH)
    print(f"\nSaved regressor to: {MODEL_PATH}")


if __name__ == "__main__":
    X, y, meta, feature_cols = load_and_preprocess_data()
    print("XGBoost Regression: Next-Month Median Sale Price Forecast")
    print(f"Rows used: {len(X):,}\n")
    print(f"Features used ({len(feature_cols)}): {', '.join(feature_cols)}\n")

    model_pipeline, holdout_metrics, selected_params = train_and_evaluate(X, y, meta)
    save_model(model_pipeline, selected_params)
