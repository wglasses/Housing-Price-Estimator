import os
import matplotlib
import numpy as np
import pandas as pd
import torch
import logging
import warnings

from pathlib import Path
from darts import TimeSeries
from darts.models.forecasting.dlinear import DLinearModel

# Paths
SCRIPT_DIR = Path(__file__).resolve().parent
MONTHLY_CSV_PATH = SCRIPT_DIR / "redfin_monthly_data.csv"
WEEKLY_CSV_PATH = SCRIPT_DIR / "redfin_weekly_data.csv"

# Data date range
DATA_BEGIN_DATE = "2012-01-01"
DATA_END_DATE = "2026-01-01"

# DLinear settings
INPUT_CHUNK_LENGTH = 12
N_EPOCHS = 50
BATCH_SIZE = 8
RANDOM_SEED = 0

logging.getLogger("lightning.pytorch").setLevel(logging.ERROR)
logging.getLogger("pytorch_lightning").setLevel(logging.ERROR)
matplotlib.use("Agg", force=True)
os.environ["MPLBACKEND"] = "Agg"

warnings.filterwarnings(
    "ignore",
    message=r"`isinstance\(treespec, LeafSpec\)` is deprecated.*",
    category=FutureWarning,
)


def normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df.columns = [col.strip().lower() for col in df.columns]

    return df


def build_city_label(city_df: pd.DataFrame) -> str:
    if {"requested_city", "requested_state_code"}.issubset(city_df.columns):
        city = str(city_df["requested_city"].iloc[0]).strip()
        state_code = str(city_df["requested_state_code"].iloc[0]).strip()
        if city and state_code:
            return f"{city}, {state_code}"

    if {"city", "state_code"}.issubset(city_df.columns):
        city = str(city_df["city"].iloc[0]).strip()
        state_code = str(city_df["state_code"].iloc[0]).strip()
        if city and state_code:
            return f"{city}, {state_code}"

    if "region" in city_df.columns:
        region = str(city_df["region"].iloc[0]).strip()
        if region:
            return region

    if "requested_city" in city_df.columns:
        city = str(city_df["requested_city"].iloc[0]).strip()
        if city:
            return city

    if "city" in city_df.columns:
        city = str(city_df["city"].iloc[0]).strip()
        if city:
            return city

    return "UNKNOWN_CITY"


def load_housing_data(csv_path: str | Path) -> pd.DataFrame:
    df = pd.read_csv(csv_path)
    df = normalize_columns(df)

    required_cols = {"period_begin", "median_sale_price"}
    missing_cols = required_cols - set(df.columns)

    if missing_cols:
        raise ValueError(f"CSV is missing required columns: {sorted(missing_cols)}")

    df["period_begin"] = pd.to_datetime(df["period_begin"], errors="coerce")
    df["median_sale_price"] = pd.to_numeric(df["median_sale_price"], errors="coerce")
    df = df.dropna(subset=["period_begin", "median_sale_price"]).copy()

    start_date = pd.Timestamp(DATA_BEGIN_DATE)
    end_date = pd.Timestamp(DATA_END_DATE)

    df = df[(df["period_begin"] >= start_date) & (df["period_begin"] <= end_date)].copy()

    if df.empty:
        raise ValueError(
            f"No rows remain after filtering between {DATA_BEGIN_DATE} and {DATA_END_DATE}."
        )

    df = df.sort_values("period_begin").reset_index(drop=True)

    return df


def split_into_city_groups(df: pd.DataFrame):
    if {"requested_city", "requested_state_code"}.issubset(df.columns):
        return list(df.groupby(["requested_city", "requested_state_code"], dropna=False))

    if {"city", "state_code"}.issubset(df.columns):
        return list(df.groupby(["city", "state_code"], dropna=False))

    if "requested_city" in df.columns:
        return list(df.groupby(["requested_city"], dropna=False))

    if "city" in df.columns:
        return list(df.groupby(["city"], dropna=False))

    if "region" in df.columns:
        return list(df.groupby(["region"], dropna=False))

    return [(("ALL_DATA",), df)]


def make_regular_series(city_df: pd.DataFrame, freq: str) -> pd.DataFrame:
    series_df = city_df[["period_begin", "median_sale_price"]].copy()
    series_df = (
        series_df.groupby("period_begin", as_index=False)["median_sale_price"]
        .mean()
        .sort_values("period_begin")
        .set_index("period_begin")
    )

    if freq == "monthly":
        regular_index = pd.date_range(
            start=series_df.index.min(),
            end=series_df.index.max(),
            freq="MS",
        )
    elif freq == "weekly":
        regular_index = pd.date_range(
            start=series_df.index.min(),
            end=series_df.index.max(),
            freq="7D",
        )
    else:
        raise ValueError(f"Unsupported freq: {freq}")

    series_df = series_df.reindex(regular_index)

    if series_df["median_sale_price"].isna().any():
        series_df["median_sale_price"] = (
            series_df["median_sale_price"].interpolate(method="time").ffill().bfill()
        )

    series_df.index.name = "period_begin"

    return series_df.reset_index()


def predict_next_price(
    city_df: pd.DataFrame,
    freq: str,
) -> tuple[str, pd.Timestamp, float]:
    city_label = build_city_label(city_df)
    series_df = make_regular_series(city_df, freq=freq)

    values = series_df["median_sale_price"].astype(np.float32).values

    if len(values) < 3:
        raise ValueError(
            f"Not enough {freq} rows to model {city_label}. Need at least 3 rows, found {len(values)}."
        )

    input_chunk_length = min(INPUT_CHUNK_LENGTH, len(values) - 1)
    kernel_size = 3 if input_chunk_length >= 3 else 1
    batch_size = min(BATCH_SIZE, max(1, len(values) - 1))

    darts_freq = "MS" if freq == "monthly" else "7D"

    series = TimeSeries.from_times_and_values(
        times=pd.DatetimeIndex(series_df["period_begin"]),
        values=values,
        fill_missing_dates=False,
        freq=darts_freq,
    )

    model = DLinearModel(
        input_chunk_length=input_chunk_length,
        output_chunk_length=1,
        kernel_size=kernel_size,
        const_init=True,
        n_epochs=N_EPOCHS,
        batch_size=batch_size,
        random_state=RANDOM_SEED,
        pl_trainer_kwargs={
            "enable_progress_bar": False,
            "logger": False,
            "enable_model_summary": False,
            "enable_checkpointing": False,
        },
    )

    model.fit(
        series,
        verbose=False,
        dataloader_kwargs={"pin_memory": False},
    )

    forecast = model.predict(
        n=1,
        dataloader_kwargs={"pin_memory": False},
    )

    predicted_price = float(forecast.values().squeeze())
    last_period = pd.Timestamp(series_df["period_begin"].max())

    if freq == "monthly":
        next_period = last_period + pd.offsets.MonthBegin(1)
    else:
        next_period = last_period + pd.Timedelta(days=7)

    return city_label, next_period, predicted_price


def run_predictions(df: pd.DataFrame, freq: str) -> pd.DataFrame:
    city_groups = split_into_city_groups(df)
    results = []

    for _, city_df in city_groups:
        city_label, next_period, predicted_price = predict_next_price(city_df, freq=freq)

        results.append(
            {
                "city": city_label,
                "prediction_date": next_period.strftime("%Y-%m-%d"),
                "predicted_median_sale_price": round(predicted_price, 2),
            }
        )

    return pd.DataFrame(results).sort_values("city").reset_index(drop=True)


if __name__ == "__main__":
    torch.manual_seed(RANDOM_SEED)
    np.random.seed(RANDOM_SEED)

    print("Next month predicted median_sale_price by city:")

    monthly_df = load_housing_data(MONTHLY_CSV_PATH)
    monthly_results_df = run_predictions(monthly_df, freq="monthly")

    print(monthly_results_df.to_string(index=False))

    print("\nNext week predicted median_sale_price by city:")

    weekly_df = load_housing_data(WEEKLY_CSV_PATH)
    weekly_results_df = run_predictions(weekly_df, freq="weekly")

    print(weekly_results_df.to_string(index=False))