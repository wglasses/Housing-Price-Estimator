#!/usr/bin/env python3

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

DATA_PATH = "src/redfin_monthly_data.csv"

BASE_FEATURES = [
    "year",
    "month",
    "month_sin",
    "month_cos",
    "city",
    "state_code",
    "median_list_price",
    "homes_sold",
    "new_listings",
    "sale_price_lag_1",
    "sale_price_lag_3",
    "sale_price_lag_6",
    "sale_price_lag_12",
    "sale_price_roll_mean_3",
    "sale_price_roll_mean_6",
    "sale_price_roll_std_3",
]

CANDIDATES = [
    "pending_sales",
    "inventory",
    "months_of_supply",
    "median_dom",
    "avg_sale_to_list",
    "sold_above_list",
    "price_drops",
    "off_market_in_two_weeks",
]


def regression_accuracy(y_true, y_pred, tolerance=0.10):
    y_true = np.asarray(y_true)
    y_pred = np.asarray(y_pred)
    nonzero_mask = y_true != 0
    rel = np.zeros(len(y_true), dtype=float)
    rel[nonzero_mask] = np.abs(y_true[nonzero_mask] - y_pred[nonzero_mask]) / np.abs(y_true[nonzero_mask])
    rel[~nonzero_mask] = np.abs(y_true[~nonzero_mask] - y_pred[~nonzero_mask])
    return float((rel <= tolerance).mean())


def mape(y_true, y_pred):
    y_true = np.asarray(y_true)
    y_pred = np.asarray(y_pred)
    mask = y_true != 0
    if not mask.any():
        return 0.0
    return float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100.0)


def build_pipeline(features):
    cat = ["city", "state_code"]
    num = [f for f in features if f not in cat]
    cat_pipeline = Pipeline(
        [
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(handle_unknown="ignore")),
        ]
    )
    num_pipeline = Pipeline(
        [
            ("imputer", SimpleImputer(strategy="median")),
        ]
    )
    pre = ColumnTransformer(
        [
            ("cat", cat_pipeline, cat),
            ("num", num_pipeline, num),
        ]
    )
    return Pipeline(
        [
            ("preprocess", pre),
            ("model", RandomForestRegressor(n_estimators=300, random_state=42, n_jobs=-1)),
        ]
    )


def prepare_data():
    df = pd.read_csv(DATA_PATH)
    df.columns = [c.strip().lower() for c in df.columns]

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

    for c in [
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
    ]:
        df[c] = pd.to_numeric(df[c], errors="coerce")

    df = df.dropna(subset=["period_begin", "city", "state_code", "median_sale_price"]).copy()
    df = df.sort_values(["city", "state_code", "period_begin"]).reset_index(drop=True)

    g = df.groupby(["city", "state_code"], sort=False)

    df["year"] = df["period_begin"].dt.year
    df["month"] = df["period_begin"].dt.month
    df["month_sin"] = np.sin(2 * np.pi * df["month"] / 12.0)
    df["month_cos"] = np.cos(2 * np.pi * df["month"] / 12.0)

    for lag in [1, 3, 6, 12]:
        df[f"sale_price_lag_{lag}"] = g["median_sale_price"].shift(lag)

    df["sale_price_roll_mean_3"] = (
        g["median_sale_price"].rolling(3, min_periods=3).mean().reset_index(level=[0, 1], drop=True)
    )
    df["sale_price_roll_mean_6"] = (
        g["median_sale_price"].rolling(6, min_periods=6).mean().reset_index(level=[0, 1], drop=True)
    )
    df["sale_price_roll_std_3"] = (
        g["median_sale_price"].rolling(3, min_periods=3).std().reset_index(level=[0, 1], drop=True)
    )

    df["target_next_month_price"] = g["median_sale_price"].shift(-1)

    model_df = df.dropna(subset=["target_next_month_price"]).copy()
    meta = model_df[["period_begin", "city", "state_code"]]
    y = model_df["target_next_month_price"]

    return model_df, meta, y


def eval_feature_set(model_df, meta, y, features):
    X = model_df[features]

    unique_months = np.sort(meta["period_begin"].dt.to_period("M").astype(str).unique())
    split_idx = max(1, int(len(unique_months) * 0.8))
    train_months = set(unique_months[:split_idx])
    test_months = set(unique_months[split_idx:])

    month_key = meta["period_begin"].dt.to_period("M").astype(str)
    tr = month_key.isin(train_months)
    te = month_key.isin(test_months)

    model = build_pipeline(features)
    model.fit(X.loc[tr], y.loc[tr])
    pred_hold = model.predict(X.loc[te])

    hold = {
        "hold_mae": mean_absolute_error(y.loc[te], pred_hold),
        "hold_rmse": np.sqrt(mean_squared_error(y.loc[te], pred_hold)),
        "hold_r2": r2_score(y.loc[te], pred_hold),
        "hold_mape": mape(y.loc[te], pred_hold),
        "hold_acc10": regression_accuracy(y.loc[te], pred_hold),
    }

    months = unique_months
    n_splits = 5
    fold_block = max(1, len(months) // (n_splits + 1))
    rows = []
    for fold in range(1, n_splits + 1):
        train_end = fold * fold_block
        test_end = min(train_end + fold_block, len(months))
        if train_end >= len(months) or test_end <= train_end:
            break

        tr_m = set(months[:train_end])
        te_m = set(months[train_end:test_end])
        tr_mask = month_key.isin(tr_m)
        te_mask = month_key.isin(te_m)
        if tr_mask.sum() == 0 or te_mask.sum() == 0:
            continue

        m = build_pipeline(features)
        m.fit(X.loc[tr_mask], y.loc[tr_mask])
        p = m.predict(X.loc[te_mask])
        rows.append(
            {
                "mae": mean_absolute_error(y.loc[te_mask], p),
                "rmse": np.sqrt(mean_squared_error(y.loc[te_mask], p)),
                "r2": r2_score(y.loc[te_mask], p),
                "mape": mape(y.loc[te_mask], p),
                "acc10": regression_accuracy(y.loc[te_mask], p),
            }
        )

    bt = pd.DataFrame(rows)

    return {
        **hold,
        "bt_mae": bt["mae"].mean(),
        "bt_rmse": bt["rmse"].mean(),
        "bt_r2": bt["r2"].mean(),
        "bt_mape": bt["mape"].mean(),
        "bt_acc10": bt["acc10"].mean(),
        "n_features": len(features),
    }


def main():
    model_df, meta, y = prepare_data()

    results = []
    results.append({"name": "BASE_16", **eval_feature_set(model_df, meta, y, BASE_FEATURES)})
    full = BASE_FEATURES + CANDIDATES
    results.append({"name": "FULL_24", **eval_feature_set(model_df, meta, y, full)})

    for c in CANDIDATES:
        feat = BASE_FEATURES + [c]
        results.append({"name": f"BASE+{c}", **eval_feature_set(model_df, meta, y, feat)})

    res = pd.DataFrame(results)
    rank = res.sort_values(["bt_rmse", "bt_mae", "bt_mape"], ascending=[True, True, True]).reset_index(drop=True)

    pd.set_option("display.max_columns", None)
    pd.set_option("display.width", 220)

    print("\n=== Ablation Results (sorted by rolling backtest RMSE) ===")
    print(
        rank[
            [
                "name",
                "n_features",
                "bt_rmse",
                "bt_mae",
                "bt_mape",
                "bt_r2",
                "bt_acc10",
                "hold_rmse",
                "hold_mae",
                "hold_mape",
                "hold_r2",
                "hold_acc10",
            ]
        ].to_string(index=False)
    )


if __name__ == "__main__":
    main()
