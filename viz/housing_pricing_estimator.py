#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import logging
import os
import warnings
from pathlib import Path
from typing import Iterable

import matplotlib
import numpy as np
import pandas as pd
import torch

try:
    from darts import TimeSeries
    from darts.dataprocessing.transformers import Scaler
    from darts.models.forecasting.dlinear import DLinearModel
    DARTS_AVAILABLE = True
except Exception:  # noqa: BLE001
    TimeSeries = None
    Scaler = None
    DLinearModel = None
    DARTS_AVAILABLE = False

from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
DATA_DIR = SCRIPT_DIR / "data"

INPUT_CANDIDATES = [
    DATA_DIR / "redfine_month_data.csv",
    DATA_DIR / "redfin_monthly_data.csv",
    DATA_DIR / "redfine_monthly_data.csv",
    SCRIPT_DIR / "redfin_monthly_data.csv",
    ROOT_DIR / "viz" / "redfin_monthly_data.csv",
    ROOT_DIR / "src" / "redfin_monthly_data.csv",
    ROOT_DIR / "redfin_monthly_data.csv",
]

DATA_BEGIN_DATE = "2016-01-01"
DATA_END_DATE = "2100-01-01"
INPUT_CHUNK_LENGTH = 12
N_EPOCHS = 50
BATCH_SIZE = 8
RANDOM_SEED = 0
DEFAULT_HORIZON_MONTHS = 1
DEFAULT_MODEL_NAME = "dlinear"
MODEL_LABELS = {
    "dlinear": "DLinear",
    "linear_regression": "Linear Regression",
    "random_forest": "Random Forest",
    "seasonal_naive": "Seasonal Naive",
}

logging.getLogger("lightning.pytorch").setLevel(logging.ERROR)
logging.getLogger("pytorch_lightning").setLevel(logging.ERROR)
matplotlib.use("Agg", force=True)
os.environ["MPLBACKEND"] = "Agg"
warnings.filterwarnings(
    "ignore",
    message=r"`isinstance\(treespec, LeafSpec\)` is deprecated.*",
    category=FutureWarning,
)


def get_calendar_encoders(freq: str = "monthly") -> dict:
    if not DARTS_AVAILABLE:
        raise RuntimeError("DLinear forecasting requires the darts package to be installed.")

    if freq == "monthly":
        return {
            "cyclic": {"future": ["month"]},
            "datetime_attribute": {"future": ["year", "quarter"]},
            "position": {"future": ["relative"]},
            "transformer": Scaler(),
        }

    if freq == "weekly":
        return {
            "cyclic": {"future": ["week", "month"]},
            "datetime_attribute": {"future": ["year", "quarter"]},
            "position": {"future": ["relative"]},
            "transformer": Scaler(),
        }

    raise ValueError(f"Unsupported freq for calendar encoders: {freq}")


def clean_text(value: object) -> str:
    return str(value or "").replace("\ufeff", "").strip()


def normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df.columns = [clean_text(col).lower() for col in df.columns]
    return df


def first_present(row: pd.Series, *keys: str) -> str:
    for key in keys:
        if key in row and clean_text(row[key]):
            return clean_text(row[key])
    return ""


def normalize_state_code(raw_code: object, raw_name: object = "") -> str:
    code = clean_text(raw_code).upper()
    if len(code) == 2 and code.isalpha():
        return code

    state_names = {
        "alabama": "AL", "alaska": "AK", "arizona": "AZ", "arkansas": "AR", "california": "CA",
        "colorado": "CO", "connecticut": "CT", "delaware": "DE", "district of columbia": "DC",
        "florida": "FL", "georgia": "GA", "hawaii": "HI", "idaho": "ID", "illinois": "IL",
        "indiana": "IN", "iowa": "IA", "kansas": "KS", "kentucky": "KY", "louisiana": "LA",
        "maine": "ME", "maryland": "MD", "massachusetts": "MA", "michigan": "MI", "minnesota": "MN",
        "mississippi": "MS", "missouri": "MO", "montana": "MT", "nebraska": "NE", "nevada": "NV",
        "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
        "north carolina": "NC", "north dakota": "ND", "ohio": "OH", "oklahoma": "OK", "oregon": "OR",
        "pennsylvania": "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD",
        "tennessee": "TN", "texas": "TX", "utah": "UT", "vermont": "VT", "virginia": "VA",
        "washington": "WA", "west virginia": "WV", "wisconsin": "WI", "wyoming": "WY",
        "puerto rico": "PR",
    }
    return state_names.get(clean_text(raw_name).lower(), "")


CITY_REGION_TYPES = {"city", "place", "town", "village", "borough", "cdp"}
STATE_REGION_TYPES = {"state", "states"}


def is_city_row(row: pd.Series) -> bool:
    region_type = clean_text(row.get("region_type", "")).lower()
    city = clean_text(row.get("city", ""))
    return region_type in CITY_REGION_TYPES or (city and region_type not in STATE_REGION_TYPES)


def extract_city_name(row: pd.Series) -> str:
    return first_present(row, "requested_city", "city", "region")


def extract_state_code(row: pd.Series) -> str:
    return normalize_state_code(
        first_present(row, "requested_state_code", "state_code"),
        first_present(row, "state", "state_name", "region"),
    )


def extract_property_type(row: pd.Series) -> str:
    return first_present(row, "property_type") or "Unknown"


def resolve_default_output_path() -> Path:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    return DATA_DIR / "redfine_monthly_predictions.csv"


def resolve_input_path(explicit_path: str | None) -> Path:
    if explicit_path:
        path = Path(explicit_path).expanduser().resolve()
        if not path.exists():
            raise FileNotFoundError(f"Input CSV not found: {path}")
        return path

    for candidate in INPUT_CANDIDATES:
        if candidate.exists():
            return candidate

    searched = "\n".join(str(path) for path in INPUT_CANDIDATES)
    raise FileNotFoundError(f"Could not find a monthly housing CSV. Searched:\n{searched}")


# Data loading --------------------------------------------------------------------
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

    if "period_end" in df.columns:
        df["period_end"] = pd.to_datetime(df["period_end"], errors="coerce")
    else:
        df["period_end"] = df["period_begin"] + pd.offsets.MonthEnd(0)

    if "region_type" in df.columns:
        df = df[df.apply(is_city_row, axis=1)].copy()
    elif "requested_city" in df.columns or "city" in df.columns:
        city_col = "requested_city" if "requested_city" in df.columns else "city"
        df = df[df[city_col].notna()].copy()

    if df.empty:
        raise ValueError(
            f"No city-level rows remain after filtering between {DATA_BEGIN_DATE} and {DATA_END_DATE}."
        )

    df["city_name"] = df.apply(extract_city_name, axis=1)
    df["state_code_norm"] = df.apply(extract_state_code, axis=1)
    df["property_type_norm"] = df.apply(extract_property_type, axis=1)

    df = df[(df["city_name"] != "") & (df["state_code_norm"] != "")].copy()
    if df.empty:
        raise ValueError("No city/state combinations were found after normalization.")

    return df.sort_values(["state_code_norm", "city_name", "property_type_norm", "period_begin"]).reset_index(drop=True)


# Forecasting helpers -------------------------------------------------------------
def split_into_city_groups(df: pd.DataFrame) -> Iterable[tuple[tuple[str, str, str], pd.DataFrame]]:
    return df.groupby(["city_name", "state_code_norm", "property_type_norm"], dropna=False)



def make_regular_series(city_df: pd.DataFrame, freq: str = "monthly") -> pd.DataFrame:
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



def normalize_model_name(model_name: str | None) -> str:
    key = clean_text(model_name or DEFAULT_MODEL_NAME).lower().replace("-", "_").replace(" ", "_")
    aliases = {
        "dlinear": "dlinear",
        "linear_regression": "linear_regression",
        "linear": "linear_regression",
        "linreg": "linear_regression",
        "random_forest": "random_forest",
        "rf": "random_forest",
        "seasonal_naive": "seasonal_naive",
        "naive": "seasonal_naive",
    }
    normalized = aliases.get(key)
    if not normalized:
        allowed = ", ".join(sorted(MODEL_LABELS))
        raise ValueError(f"Unsupported model_name {model_name!r}. Allowed values: {allowed}")
    return normalized



def model_label(model_name: str) -> str:
    return MODEL_LABELS.get(model_name, model_name)



def model_metadata_base(city_df: pd.DataFrame) -> tuple[str, str, str, pd.DataFrame, np.ndarray]:
    first_row = city_df.iloc[0]
    city_name = clean_text(first_row["city_name"])
    state_code = clean_text(first_row["state_code_norm"])
    property_type = clean_text(first_row["property_type_norm"]) or "Unknown"
    series_df = make_regular_series(city_df, freq="monthly")
    values = series_df["median_sale_price"].astype(float).to_numpy()
    if len(values) < 3:
        raise ValueError(
            f"Not enough monthly rows to model {city_name}, {state_code}. Need at least 3 rows, found {len(values)}."
        )
    return city_name, state_code, property_type, series_df, values



def build_lagged_training_matrix(values: np.ndarray, lag_length: int = INPUT_CHUNK_LENGTH) -> tuple[np.ndarray, np.ndarray, int]:
    lag_length = min(int(lag_length), max(1, len(values) - 1))
    rows: list[np.ndarray] = []
    targets: list[float] = []
    for index in range(lag_length, len(values)):
        rows.append(values[index - lag_length:index])
        targets.append(float(values[index]))
    if not rows:
        raise ValueError("Not enough observations to create a lagged training matrix.")
    return np.vstack(rows), np.asarray(targets, dtype=float), lag_length



def iterative_forecast_from_regressor(regressor, values: np.ndarray, horizon_months: int) -> np.ndarray:
    X, y, lag_length = build_lagged_training_matrix(values)
    regressor.fit(X, y)
    history = values.astype(float).tolist()
    forecasts: list[float] = []
    for _ in range(horizon_months):
        features = np.asarray(history[-lag_length:], dtype=float).reshape(1, -1)
        next_value = float(regressor.predict(features).reshape(-1)[0])
        forecasts.append(next_value)
        history.append(next_value)
    return np.asarray(forecasts, dtype=float)



def forecast_dlinear(series_df: pd.DataFrame, values: np.ndarray, horizon_months: int) -> np.ndarray:
    if not DARTS_AVAILABLE:
        raise RuntimeError("DLinear forecasting requires the darts package to be installed.")

    input_chunk_length = min(INPUT_CHUNK_LENGTH, len(values) - 1)
    kernel_size = 2 if input_chunk_length >= 3 else 1
    batch_size = min(BATCH_SIZE, max(1, len(values) - 1))

    series = TimeSeries.from_times_and_values(
        times=pd.DatetimeIndex(series_df["period_begin"]),
        values=values.astype(np.float32),
        fill_missing_dates=False,
        freq="MS",
    )

    model = DLinearModel(
        input_chunk_length=input_chunk_length,
        output_chunk_length=1,
        kernel_size=kernel_size,
        const_init=True,
        n_epochs=N_EPOCHS,
        batch_size=batch_size,
        random_state=RANDOM_SEED,
        add_encoders=get_calendar_encoders("monthly"),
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
        n=horizon_months,
        dataloader_kwargs={"pin_memory": False},
    )
    return forecast.values().reshape(-1).astype(float)



def forecast_linear_regression(values: np.ndarray, horizon_months: int) -> np.ndarray:
    regressor = LinearRegression()
    return iterative_forecast_from_regressor(regressor, values, horizon_months)



def forecast_random_forest(values: np.ndarray, horizon_months: int) -> np.ndarray:
    regressor = RandomForestRegressor(
        n_estimators=300,
        random_state=RANDOM_SEED,
        min_samples_leaf=1,
        n_jobs=1,
    )
    return iterative_forecast_from_regressor(regressor, values, horizon_months)



def forecast_seasonal_naive(values: np.ndarray, horizon_months: int, season_length: int = 12) -> np.ndarray:
    history = values.astype(float).tolist()
    forecasts: list[float] = []
    season_length = max(1, min(season_length, len(history)))
    for step in range(horizon_months):
        if len(history) >= season_length:
            next_value = float(history[-season_length])
        else:
            next_value = float(history[-1])
        forecasts.append(next_value)
        history.append(next_value)
    return np.asarray(forecasts, dtype=float)



def build_prediction_frame(
    city_name: str,
    state_code: str,
    property_type: str,
    series_df: pd.DataFrame,
    forecast_values: np.ndarray,
    model_name: str,
) -> tuple[pd.DataFrame, dict[str, object]]:
    source_last_period = pd.Timestamp(series_df["period_begin"].max()).strftime("%Y-%m-%d")
    start_date = pd.Timestamp(source_last_period) + pd.offsets.MonthBegin(1)
    forecast_times = pd.date_range(start=start_date, periods=len(forecast_values), freq="MS")
    generated_at = pd.Timestamp.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC")

    predictions_df = pd.DataFrame(
        {
            "city": city_name,
            "state_code": state_code,
            "property_type": property_type,
            "prediction_date": forecast_times.strftime("%Y-%m-%d"),
            "predicted_median_sale_price": np.round(forecast_values.astype(float), 2),
            "model_name": model_name,
            "is_prediction": True,
            "source_last_period": source_last_period,
            "generated_at": generated_at,
        }
    )

    metadata = {
        "city": city_name,
        "state_code": state_code,
        "property_type": property_type,
        "source_last_period": source_last_period,
        "observations": int(len(series_df)),
        "model_name": model_name,
        "model_label": model_label(model_name),
    }
    return predictions_df, metadata



def predict_future_prices(city_df: pd.DataFrame, horizon_months: int, model_name: str = DEFAULT_MODEL_NAME) -> tuple[pd.DataFrame, dict[str, object]]:
    model_name = normalize_model_name(model_name)
    city_name, state_code, property_type, series_df, values = model_metadata_base(city_df)

    if model_name == "dlinear":
        forecast_values = forecast_dlinear(series_df, values, horizon_months)
    elif model_name == "linear_regression":
        forecast_values = forecast_linear_regression(values, horizon_months)
    elif model_name == "random_forest":
        forecast_values = forecast_random_forest(values, horizon_months)
    elif model_name == "seasonal_naive":
        forecast_values = forecast_seasonal_naive(values, horizon_months)
    else:  # pragma: no cover
        raise ValueError(f"Unsupported model_name {model_name!r}")

    return build_prediction_frame(city_name, state_code, property_type, series_df, forecast_values, model_name)



def filter_city_data(df: pd.DataFrame, city: str, state_code: str, property_type: str | None = None) -> pd.DataFrame:
    city_clean = clean_text(city).casefold()
    state_code_clean = clean_text(state_code).upper()
    filtered = df[
        (df["city_name"].astype(str).str.strip().str.casefold() == city_clean)
        & (df["state_code_norm"].astype(str).str.strip().str.upper() == state_code_clean)
    ].copy()

    if property_type:
        property_clean = clean_text(property_type)
        filtered = filtered[
            filtered["property_type_norm"].astype(str).str.strip() == property_clean
        ].copy()

    if filtered.empty:
        if property_type:
            raise ValueError(f"No rows found for {city}, {state_code_clean} with property_type={property_type!r}.")
        raise ValueError(f"No rows found for {city}, {state_code_clean}.")

    return filtered.sort_values("period_begin").reset_index(drop=True)



def read_prediction_csv(output_path: str | Path) -> pd.DataFrame:
    output = Path(output_path)
    if not output.exists() or output.stat().st_size == 0:
        return pd.DataFrame(
            columns=[
                "city", "state_code", "property_type", "prediction_date", "predicted_median_sale_price",
                "model_name", "is_prediction", "source_last_period", "generated_at",
            ]
        )

    existing = pd.read_csv(output)
    existing = normalize_columns(existing)
    for column in ["city", "state_code", "property_type", "prediction_date", "model_name", "source_last_period", "generated_at"]:
        if column not in existing.columns:
            existing[column] = ""
    if "predicted_median_sale_price" not in existing.columns:
        existing["predicted_median_sale_price"] = np.nan
    if "is_prediction" not in existing.columns:
        existing["is_prediction"] = True
    return existing



def write_prediction_csv(df: pd.DataFrame, output_path: str | Path) -> Path:
    output = Path(output_path).expanduser().resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    ordered_cols = [
        "city", "state_code", "property_type", "prediction_date", "predicted_median_sale_price",
        "model_name", "is_prediction", "source_last_period", "generated_at",
    ]
    writable = df.copy()
    for col in ordered_cols:
        if col not in writable.columns:
            writable[col] = ""
    writable = writable[ordered_cols].sort_values(["state_code", "city", "property_type", "prediction_date"]).reset_index(drop=True)
    writable.to_csv(output, index=False)
    return output



def upsert_predictions(output_path: str | Path, predictions_df: pd.DataFrame) -> Path:
    existing = read_prediction_csv(output_path)
    if existing.empty:
        return write_prediction_csv(predictions_df, output_path)

    keys_to_replace = predictions_df[["city", "state_code", "property_type"]].drop_duplicates()

    if not existing.empty:
        existing["_city_key"] = existing["city"].astype(str).str.strip().str.casefold()
        existing["_state_key"] = existing["state_code"].astype(str).str.strip().str.upper()
        existing["_property_key"] = existing["property_type"].astype(str).str.strip()

        replace_keys = {
            (
                clean_text(row["city"]).casefold(),
                clean_text(row["state_code"]).upper(),
                clean_text(row["property_type"]),
            )
            for _, row in keys_to_replace.iterrows()
        }
        existing = existing[
            ~existing.apply(
                lambda row: (row["_city_key"], row["_state_key"], row["_property_key"]) in replace_keys,
                axis=1,
            )
        ].copy()
        existing = existing.drop(columns=["_city_key", "_state_key", "_property_key"], errors="ignore")

    combined = pd.concat([existing, predictions_df], ignore_index=True)
    return write_prediction_csv(combined, output_path)



def delete_predictions(output_path: str | Path, city: str, state_code: str, property_type: str | None = None) -> int:
    existing = read_prediction_csv(output_path)
    if existing.empty:
        return 0

    city_key = clean_text(city).casefold()
    state_key = clean_text(state_code).upper()
    mask = (
        existing["city"].astype(str).str.strip().str.casefold() == city_key
    ) & (
        existing["state_code"].astype(str).str.strip().str.upper() == state_key
    )
    if property_type:
        property_key = clean_text(property_type)
        mask &= existing["property_type"].astype(str).str.strip() == property_key

    removed = int(mask.sum())
    if removed:
        write_prediction_csv(existing.loc[~mask].copy(), output_path)
    return removed



def generate_city_predictions(
    input_path: str | Path | None,
    output_path: str | Path,
    city: str,
    state_code: str,
    property_type: str | None = None,
    horizon_months: int = DEFAULT_HORIZON_MONTHS,
    model_name: str = DEFAULT_MODEL_NAME,
) -> dict[str, object]:
    input_resolved = resolve_input_path(str(input_path) if input_path else None)
    df = load_housing_data(input_resolved)
    city_df = filter_city_data(df, city=city, state_code=state_code, property_type=property_type)
    predictions_df, metadata = predict_future_prices(city_df, horizon_months=horizon_months, model_name=model_name)
    output_resolved = upsert_predictions(output_path, predictions_df)
    first_prediction = predictions_df.sort_values("prediction_date").iloc[0].to_dict()
    return {
        "saved_to": str(output_resolved),
        "prediction_count": int(len(predictions_df)),
        "prediction": {
            key: (value.item() if hasattr(value, "item") else value)
            for key, value in first_prediction.items()
        },
        "metadata": metadata,
    }



def run_predictions(df: pd.DataFrame, horizon_months: int, model_name: str = DEFAULT_MODEL_NAME) -> tuple[pd.DataFrame, list[str]]:
    results: list[pd.DataFrame] = []
    skipped: list[str] = []

    for (_, _, _), city_df in split_into_city_groups(df):
        try:
            predictions_df, _ = predict_future_prices(city_df, horizon_months=horizon_months, model_name=model_name)
            results.append(predictions_df)
        except Exception as exc:  # noqa: BLE001
            first_row = city_df.iloc[0]
            skipped.append(
                f"{clean_text(first_row['city_name'])}, {clean_text(first_row['state_code_norm'])}: {exc}"
            )

    if not results:
        raise ValueError("No forecasts were generated. All city groups were skipped.")

    combined = pd.concat(results, ignore_index=True)
    combined = combined.sort_values(["state_code", "city", "property_type", "prediction_date"]).reset_index(drop=True)
    return combined, skipped


# CLI -----------------------------------------------------------------------------
def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate future monthly median sale price forecasts for each city and save them to a CSV the D3 site can load."
    )
    parser.add_argument("--input", type=str, default=None, help="Path to the monthly historical housing CSV.")
    parser.add_argument(
        "--output",
        type=str,
        default=str(resolve_default_output_path()),
        help="Path for the prediction CSV output.",
    )
    parser.add_argument(
        "--horizon-months",
        type=int,
        default=DEFAULT_HORIZON_MONTHS,
        help=f"Number of future months to forecast per city (default: {DEFAULT_HORIZON_MONTHS}).",
    )
    parser.add_argument("--city", type=str, default=None, help="Generate/save predictions for one city only.")
    parser.add_argument("--state-code", type=str, default=None, help="State code for --city.")
    parser.add_argument("--property-type", type=str, default=None, help="Optional property type filter.")
    parser.add_argument(
        "--model-name",
        type=str,
        default=DEFAULT_MODEL_NAME,
        help=f"Prediction model to use (default: {DEFAULT_MODEL_NAME}).",
    )
    parser.add_argument(
        "--print-json",
        action="store_true",
        help="Print a compact JSON summary to stdout after saving predictions.",
    )
    return parser.parse_args()



def main() -> None:
    args = parse_args()
    if args.horizon_months < 1:
        raise ValueError("--horizon-months must be at least 1.")

    torch.manual_seed(RANDOM_SEED)
    np.random.seed(RANDOM_SEED)

    output_path = Path(args.output).expanduser().resolve()
    model_name = normalize_model_name(args.model_name)

    if args.city or args.state_code:
        if not args.city or not args.state_code:
            raise ValueError("--city and --state-code must be provided together.")
        result = generate_city_predictions(
            input_path=args.input,
            output_path=output_path,
            city=args.city,
            state_code=args.state_code,
            property_type=args.property_type,
            horizon_months=args.horizon_months,
            model_name=model_name,
        )
        if args.print_json:
            print(json.dumps(result, indent=2))
        else:
            prediction = result["prediction"]
            print(
                f"Saved {result['prediction_count']} prediction(s) for {prediction['city']}, {prediction['state_code']} "
                f"using {model_label(model_name)} to {result['saved_to']}"
            )
        return

    input_path = resolve_input_path(args.input)
    monthly_df = load_housing_data(input_path)
    monthly_results_df, skipped = run_predictions(monthly_df, horizon_months=args.horizon_months, model_name=model_name)
    saved_to = write_prediction_csv(monthly_results_df, output_path)

    if args.print_json:
        print(
            json.dumps(
                {
                    "saved_to": str(saved_to),
                    "prediction_count": int(len(monthly_results_df)),
                    "skipped": skipped,
                    "model_name": model_name,
                    "model_label": model_label(model_name),
                },
                indent=2,
            )
        )
        return

    print(f"Saved {len(monthly_results_df)} prediction rows to {saved_to} using {model_label(model_name)}")
    if skipped:
        print("Skipped groups:")
        for item in skipped:
            print(f"- {item}")


if __name__ == "__main__":
    main()
