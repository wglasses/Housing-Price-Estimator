#!/usr/bin/env python3
from __future__ import annotations

import logging
import os
import warnings
from pathlib import Path
from typing import Iterable, Sequence

import joblib
import matplotlib
import numpy as np
import pandas as pd

try:
    import torch
except Exception:  # noqa: BLE001
    torch = None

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

from sklearn.base import clone
from sklearn.ensemble import ExtraTreesRegressor, GradientBoostingRegressor, RandomForestRegressor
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

PREDICTION_OUTPUT_FILENAME = "redfine_monthly_predictions.csv"
DATA_BEGIN_DATE = "2016-01-01"
DATA_END_DATE = "2100-01-01"
INPUT_CHUNK_LENGTH = 12
N_EPOCHS = 50
BATCH_SIZE = 8
RANDOM_SEED = 0
DEFAULT_HORIZON_MONTHS = 1
DEFAULT_MODEL_NAME = "hybrid_ensemble"
SAVED_RF_MODEL_PATH = ROOT_DIR / "src" / "random_forest_model.pkl"
SAVED_XGBOOST_MODEL_PATH = ROOT_DIR / "src" / "xgboost_regressor.pkl"

# To add a new prediction model:
#   1) Create a new forecast_* function below with the shared signature:
#        forecast_my_model(*, series_df, values, horizon_months, **kwargs) -> np.ndarray
#   2) Add one entry here with:
#        - label: UI/display name
#        - method: forecast function name to call
#        - aliases: accepted API/input aliases
#        - description: optional UI/help text
#        - method_kwargs: optional kwargs passed into the method
PREDICTION_MODEL_CONFIGS = {
    "hybrid_ensemble": {
        "label": "Hybrid Ensemble",
        "method": "forecast_hybrid_ensemble",
        "aliases": ["hybrid_ensemble", "hybrid", "ensemble", "stacked_ensemble"],
        "description": "Blends linear, random forest, extra trees, gradient boosting, and seasonal forecasts using recent rolling validation accuracy.",
        "method_kwargs": {
            "validation_window": 6,
            "min_train_months": 24,
        },
    },
    "dlinear": {
        "label": "DLinear",
        "method": "forecast_dlinear",
        "aliases": ["dlinear"],
        "description": "DLinear time-series model with monthly calendar encoders.",
        "method_kwargs": {},
    },
    "linear_regression": {
        "label": "Linear Regression",
        "method": "forecast_linear_regression",
        "aliases": ["linear_regression", "linear", "linreg"],
        "description": "Autoregressive linear regression over lagged monthly prices.",
        "method_kwargs": {},
    },
    "random_forest": {
        "label": "Random Forest",
        "method": "forecast_random_forest",
        "aliases": ["random_forest", "randomforest", "rf"],
        "description": "Autoregressive random forest over lagged monthly prices.",
        "method_kwargs": {
            "n_estimators": 300,
            "min_samples_leaf": 1,
            "n_jobs": 1,
        },
    },
    "xgboost": {
        "label": "XGBoost",
        "method": "forecast_xgboost",
        "aliases": ["xgboost", "xgb"],
        "description": "Gradient-boosted tree regression over monthly market features.",
        "method_kwargs": {},
    },
    "seasonal_naive": {
        "label": "Seasonal Naive",
        "method": "forecast_seasonal_naive",
        "aliases": ["seasonal_naive", "naive"],
        "description": "Repeats the value from the same month in the prior seasonal cycle.",
        "method_kwargs": {
            "season_length": 12,
        },
    },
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

if torch is not None:
    torch.manual_seed(RANDOM_SEED)
np.random.seed(RANDOM_SEED)


def clean_text(value: object) -> str:
    return str(value or "").replace("\ufeff", "").strip()


def build_model_aliases() -> dict[str, str]:
    aliases: dict[str, str] = {}
    for key, config in PREDICTION_MODEL_CONFIGS.items():
        normalized_key = key.lower().replace("-", "_").replace(" ", "_")
        aliases[normalized_key] = key
        for alias in config.get("aliases", []):
            normalized_alias = clean_text(alias).lower().replace("-", "_").replace(" ", "_")
            if normalized_alias:
                aliases[normalized_alias] = key
    return aliases


MODEL_ALIASES = build_model_aliases()
_SAVED_RF_PIPELINE = None
_SAVED_XGBOOST_PIPELINE = None
_SAVED_RF_LOAD_ERROR = ""
_SAVED_XGBOOST_LOAD_ERROR = ""


def saved_model_availability(model_key: str) -> tuple[bool, str]:
    if model_key == "dlinear":
        return (DARTS_AVAILABLE, "" if DARTS_AVAILABLE else "darts is not installed")
    if model_key == "random_forest":
        if not SAVED_RF_MODEL_PATH.exists():
            return (False, f"saved model not found at {SAVED_RF_MODEL_PATH}")
        pipeline = load_saved_random_forest_pipeline()
        reason = _SAVED_RF_LOAD_ERROR or f"saved model could not be loaded from {SAVED_RF_MODEL_PATH}"
        return (pipeline is not None, "" if pipeline is not None else reason)
    if model_key == "xgboost":
        if not SAVED_XGBOOST_MODEL_PATH.exists():
            return (False, f"saved model not found at {SAVED_XGBOOST_MODEL_PATH}")
        pipeline = load_saved_xgboost_pipeline()
        reason = _SAVED_XGBOOST_LOAD_ERROR or f"saved model could not be loaded from {SAVED_XGBOOST_MODEL_PATH}"
        return (pipeline is not None, "" if pipeline is not None else reason)
    return (True, "")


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


def list_model_options(*, include_unavailable: bool = True) -> list[dict[str, object]]:
    options: list[dict[str, object]] = []
    for key, config in PREDICTION_MODEL_CONFIGS.items():
        available, unavailable_reason = saved_model_availability(key)
        if include_unavailable or available:
            options.append(
                {
                    "key": key,
                    "label": config["label"],
                    "description": config.get("description", ""),
                    "aliases": list(config.get("aliases", [])),
                    "method": clean_text(config.get("method")),
                    "available": available,
                    "unavailable_reason": unavailable_reason,
                }
            )
    return options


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
        "alabama": "AL",
        "alaska": "AK",
        "arizona": "AZ",
        "arkansas": "AR",
        "california": "CA",
        "colorado": "CO",
        "connecticut": "CT",
        "delaware": "DE",
        "district of columbia": "DC",
        "florida": "FL",
        "georgia": "GA",
        "hawaii": "HI",
        "idaho": "ID",
        "illinois": "IL",
        "indiana": "IN",
        "iowa": "IA",
        "kansas": "KS",
        "kentucky": "KY",
        "louisiana": "LA",
        "maine": "ME",
        "maryland": "MD",
        "massachusetts": "MA",
        "michigan": "MI",
        "minnesota": "MN",
        "mississippi": "MS",
        "missouri": "MO",
        "montana": "MT",
        "nebraska": "NE",
        "nevada": "NV",
        "new hampshire": "NH",
        "new jersey": "NJ",
        "new mexico": "NM",
        "new york": "NY",
        "north carolina": "NC",
        "north dakota": "ND",
        "ohio": "OH",
        "oklahoma": "OK",
        "oregon": "OR",
        "pennsylvania": "PA",
        "rhode island": "RI",
        "south carolina": "SC",
        "south dakota": "SD",
        "tennessee": "TN",
        "texas": "TX",
        "utah": "UT",
        "vermont": "VT",
        "virginia": "VA",
        "washington": "WA",
        "west virginia": "WV",
        "wisconsin": "WI",
        "wyoming": "WY",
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
    return DATA_DIR / PREDICTION_OUTPUT_FILENAME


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
    normalized = MODEL_ALIASES.get(key)
    if not normalized:
        allowed = ", ".join(sorted(PREDICTION_MODEL_CONFIGS))
        raise ValueError(f"Unsupported model_name {model_name!r}. Allowed values: {allowed}")
    return normalized


def model_label(model_name: str) -> str:
    normalized = normalize_model_name(model_name)
    return str(PREDICTION_MODEL_CONFIGS[normalized]["label"])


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


def build_lagged_training_matrix(
    values: np.ndarray,
    lag_length: int = INPUT_CHUNK_LENGTH,
) -> tuple[np.ndarray, np.ndarray, int]:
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



def safe_ratio(numerator: float, denominator: float, default: float = 0.0) -> float:
    if not np.isfinite(numerator) or not np.isfinite(denominator) or abs(denominator) < 1e-9:
        return default
    return float(numerator / denominator)


def month_start_after(period: object, months: int = 1) -> pd.Timestamp:
    base = pd.Timestamp(period).to_period("M").to_timestamp()
    return base + pd.DateOffset(months=months)


def normalize_month_key(value: object) -> str:
    if value is None:
        return ""
    text = clean_text(value)
    if not text:
        return ""
    parsed = pd.to_datetime(text, errors="coerce")
    if pd.isna(parsed):
        return ""
    return pd.Timestamp(parsed).to_period("M").to_timestamp().strftime("%Y-%m-%d")


def normalize_target_months(target_months: Sequence[object] | None) -> list[str]:
    if not target_months:
        return []
    months = sorted({month for month in (normalize_month_key(value) for value in target_months) if month})
    return months


def build_ml_feature_row(
    history: list[float] | np.ndarray,
    target_period: object,
    lag_length: int,
    time_index: int,
) -> np.ndarray:
    """Build one feature row for the hybrid tree/linear models.

    The row intentionally mixes raw price level, recent momentum, rolling means,
    year-over-year movement, seasonal calendar signals, and normalized lag shape.
    This gives the ensemble both short-term trend and seasonality information.
    """
    h = np.asarray(history, dtype=float)
    if h.size == 0:
        raise ValueError("History cannot be empty when building model features.")

    last = float(h[-1])
    denom = max(abs(last), 1.0)
    period = pd.Timestamp(target_period)
    month_angle = 2.0 * np.pi * (period.month - 1) / 12.0
    quarter_angle = 2.0 * np.pi * (period.quarter - 1) / 4.0

    def trailing_mean(window: int) -> float:
        return float(np.mean(h[-min(window, h.size):]))

    def trailing_std(window: int) -> float:
        values = h[-min(window, h.size):]
        return float(np.std(values)) if values.size > 1 else 0.0

    mean_3 = trailing_mean(3)
    mean_6 = trailing_mean(6)
    mean_12 = trailing_mean(12)
    mom_1 = safe_ratio(last - float(h[-2]), float(h[-2])) if h.size >= 2 else 0.0
    trend_3 = safe_ratio(last - float(h[-4]), denom) if h.size >= 4 else 0.0
    trend_6 = safe_ratio(last - float(h[-7]), denom) if h.size >= 7 else 0.0
    yoy_12 = safe_ratio(last - float(h[-13]), float(h[-13])) if h.size >= 13 else 0.0

    lags = h[-lag_length:]
    if lags.size < lag_length:
        lags = np.pad(lags, (lag_length - lags.size, 0), mode="edge")
    lag_shape = (lags - last) / denom

    features = [
        last,
        np.log1p(max(last, 0.0)),
        mean_3,
        mean_6,
        mean_12,
        safe_ratio(mean_3 - mean_12, denom),
        safe_ratio(trailing_std(3), denom),
        safe_ratio(trailing_std(6), denom),
        safe_ratio(trailing_std(12), denom),
        mom_1,
        trend_3,
        trend_6,
        yoy_12,
        np.sin(month_angle),
        np.cos(month_angle),
        np.sin(quarter_angle),
        np.cos(quarter_angle),
        float(time_index),
        float(time_index ** 2) / 1000.0,
    ]
    features.extend(lag_shape.tolist())
    return np.asarray(features, dtype=float)


def build_ml_training_matrix(
    series_df: pd.DataFrame,
    values: np.ndarray,
    lag_length: int = INPUT_CHUNK_LENGTH,
) -> tuple[np.ndarray, np.ndarray, int]:
    lag_length = min(int(lag_length), max(1, len(values) - 1))
    periods = pd.to_datetime(series_df["period_begin"]).reset_index(drop=True)
    rows: list[np.ndarray] = []
    targets: list[float] = []
    for index in range(lag_length, len(values)):
        rows.append(build_ml_feature_row(values[:index], periods.iloc[index], lag_length, index))
        targets.append(float(values[index]))
    if not rows:
        raise ValueError("Not enough observations to create hybrid model features.")
    return np.vstack(rows), np.asarray(targets, dtype=float), lag_length


def iterative_forecast_from_feature_model(
    model,
    series_df: pd.DataFrame,
    values: np.ndarray,
    horizon_months: int,
    lag_length: int = INPUT_CHUNK_LENGTH,
) -> np.ndarray:
    X, y, fitted_lag_length = build_ml_training_matrix(series_df, values, lag_length=lag_length)
    model.fit(X, y)
    history = values.astype(float).tolist()
    last_period = pd.Timestamp(series_df["period_begin"].max())
    forecasts: list[float] = []
    for step in range(1, horizon_months + 1):
        target_period = month_start_after(last_period, step)
        features = build_ml_feature_row(history, target_period, fitted_lag_length, len(history)).reshape(1, -1)
        next_value = float(np.asarray(model.predict(features)).reshape(-1)[0])
        forecasts.append(next_value)
        history.append(next_value)
    return np.asarray(forecasts, dtype=float)


def clip_forecast_to_recent_range(forecast_values: np.ndarray, values: np.ndarray) -> np.ndarray:
    """Keep one bad base model from creating unrealistic housing-price jumps."""
    recent = values[-min(12, len(values)):].astype(float)
    recent = recent[np.isfinite(recent)]
    if recent.size == 0:
        return forecast_values.astype(float)

    last = float(recent[-1])
    recent_low = float(np.min(recent))
    recent_high = float(np.max(recent))
    lower = max(1.0, min(recent_low * 0.70, last * 0.70))
    upper = max(recent_high * 1.30, last * 1.30, lower + 1.0)
    return np.clip(forecast_values.astype(float), lower, upper)


def make_hybrid_base_models(random_seed: int = RANDOM_SEED) -> dict[str, object]:
    return {
        "linear": LinearRegression(),
        "random_forest": RandomForestRegressor(
            n_estimators=180,
            random_state=random_seed,
            min_samples_leaf=1,
            n_jobs=1,
        ),
        "extra_trees": ExtraTreesRegressor(
            n_estimators=180,
            random_state=random_seed + 11,
            min_samples_leaf=1,
            n_jobs=1,
        ),
        "gradient_boosting": GradientBoostingRegressor(
            n_estimators=160,
            learning_rate=0.035,
            max_depth=2,
            random_state=random_seed + 23,
        ),
    }


def forecast_model_one_step(model, series_df: pd.DataFrame, values: np.ndarray, lag_length: int) -> float:
    forecast = iterative_forecast_from_feature_model(
        clone(model),
        series_df=series_df,
        values=values,
        horizon_months=1,
        lag_length=lag_length,
    )
    return float(forecast[0])


def rolling_validation_weights(
    series_df: pd.DataFrame,
    values: np.ndarray,
    base_models: dict[str, object],
    validation_window: int,
    min_train_months: int,
    lag_length: int,
) -> dict[str, float]:
    n = len(values)
    minimum_train = max(lag_length + 3, min_train_months)
    if n <= minimum_train + 1:
        equal_weight = 1.0 / max(1, len(base_models) + 1)
        return {**{name: equal_weight for name in base_models}, "seasonal_naive": equal_weight}

    start_index = max(minimum_train, n - max(1, validation_window))
    errors: dict[str, list[float]] = {name: [] for name in base_models}
    errors["seasonal_naive"] = []

    for target_index in range(start_index, n):
        train_values = values[:target_index]
        train_series_df = series_df.iloc[:target_index].reset_index(drop=True)
        actual = float(values[target_index])
        scale = max(abs(actual), 1.0)

        for name, model in base_models.items():
            try:
                pred = forecast_model_one_step(model, train_series_df, train_values, lag_length)
                if np.isfinite(pred):
                    errors[name].append(abs(pred - actual) / scale)
            except Exception:  # noqa: BLE001
                continue

        try:
            naive_pred = forecast_seasonal_naive(
                series_df=train_series_df,
                values=train_values,
                horizon_months=1,
            )[0]
            if np.isfinite(naive_pred):
                errors["seasonal_naive"].append(abs(float(naive_pred) - actual) / scale)
        except Exception:  # noqa: BLE001
            pass

    inverse_scores: dict[str, float] = {}
    for name, model_errors in errors.items():
        if not model_errors:
            inverse_scores[name] = 0.0
            continue
        median_error = float(np.median(model_errors))
        inverse_scores[name] = 1.0 / max(median_error, 0.005)

    total = sum(inverse_scores.values())
    if total <= 0:
        equal_weight = 1.0 / max(1, len(inverse_scores))
        return {name: equal_weight for name in inverse_scores}

    return {name: score / total for name, score in inverse_scores.items()}


def forecast_dlinear(*, series_df: pd.DataFrame, values: np.ndarray, horizon_months: int, **_: object) -> np.ndarray:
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



def forecast_hybrid_ensemble(
    *,
    series_df: pd.DataFrame,
    values: np.ndarray,
    horizon_months: int,
    validation_window: int = 6,
    min_train_months: int = 24,
    **_: object,
) -> np.ndarray:
    """Custom blended forecast model for the web app.

    The ensemble trains several different regressors on the same housing series:
      - linear regression for a simple local trend view,
      - random forest for nonlinear lag patterns,
      - extra trees for a less-correlated tree estimate,
      - gradient boosting for smoother additive corrections,
      - seasonal naive as a stability/seasonality anchor.

    It then performs a small rolling validation over the most recent months and
    gives more weight to the models that were recently more accurate for this
    exact city/property time series.
    """
    values = values.astype(float)
    if len(values) < 3:
        return forecast_seasonal_naive(series_df=series_df, values=values, horizon_months=horizon_months)

    lag_length = min(INPUT_CHUNK_LENGTH, max(1, len(values) - 1))
    base_models = make_hybrid_base_models(RANDOM_SEED)
    weights = rolling_validation_weights(
        series_df=series_df,
        values=values,
        base_models=base_models,
        validation_window=validation_window,
        min_train_months=min_train_months,
        lag_length=lag_length,
    )

    forecasts: dict[str, np.ndarray] = {}
    for name, model in base_models.items():
        try:
            forecast = iterative_forecast_from_feature_model(
                clone(model),
                series_df=series_df,
                values=values,
                horizon_months=horizon_months,
                lag_length=lag_length,
            )
            if np.all(np.isfinite(forecast)):
                forecasts[name] = forecast.astype(float)
        except Exception:  # noqa: BLE001
            continue

    try:
        seasonal_forecast = forecast_seasonal_naive(
            series_df=series_df,
            values=values,
            horizon_months=horizon_months,
        )
        if np.all(np.isfinite(seasonal_forecast)):
            forecasts["seasonal_naive"] = seasonal_forecast.astype(float)
    except Exception:  # noqa: BLE001
        pass

    usable_weights = {name: weights.get(name, 0.0) for name in forecasts}
    total_weight = sum(usable_weights.values())
    if not forecasts:
        forecast = forecast_linear_regression(
            series_df=series_df,
            values=values,
            horizon_months=horizon_months,
        )
        return clip_forecast_to_recent_range(forecast, values)

    if total_weight <= 0:
        equal = 1.0 / len(forecasts)
        usable_weights = {name: equal for name in forecasts}
        total_weight = 1.0

    combined = np.zeros(horizon_months, dtype=float)
    for name, forecast in forecasts.items():
        combined += forecast * (usable_weights[name] / total_weight)

    return clip_forecast_to_recent_range(combined, values)


def forecast_linear_regression(
    *,
    series_df: pd.DataFrame,
    values: np.ndarray,
    horizon_months: int,
    **_: object,
) -> np.ndarray:
    del series_df
    regressor = LinearRegression()
    return iterative_forecast_from_regressor(regressor, values, horizon_months)


def forecast_random_forest(
    *,
    city_df: pd.DataFrame,
    series_df: pd.DataFrame,
    values: np.ndarray,
    horizon_months: int,
    **_: object,
) -> np.ndarray:
    pipeline = load_saved_random_forest_pipeline()
    if pipeline is None:
        raise FileNotFoundError(
            f"Saved model not found at {SAVED_RF_MODEL_PATH}. "
            "Train it first with: python src/random_forest_estimator.py"
        )

    latest_row = city_df.sort_values("period_begin").iloc[-1]
    city_name = clean_text(latest_row.get("city", "")) or clean_text(latest_row.get("city_name", ""))
    state_code = clean_text(latest_row.get("state_code", "")).upper() or clean_text(latest_row.get("state_code_norm", "")).upper()
    if not city_name or not state_code:
        raise ValueError("City/state values are required to run the saved Random Forest model.")

    history = values.astype(float).tolist()
    forecasts: list[float] = []
    next_period = pd.Timestamp(series_df["period_begin"].max()) + pd.offsets.MonthBegin(1)

    for _ in range(horizon_months):
        feature_row = build_saved_rf_feature_row(
            latest_row=latest_row,
            city_name=city_name,
            state_code=state_code,
            history=history,
            period_begin=next_period,
        )
        prediction = float(pipeline.predict(pd.DataFrame([feature_row]))[0])
        forecasts.append(prediction)
        history.append(prediction)
        next_period = next_period + pd.offsets.MonthBegin(1)

    return np.asarray(forecasts, dtype=float)


def load_saved_random_forest_pipeline():
    global _SAVED_RF_PIPELINE, _SAVED_RF_LOAD_ERROR
    if _SAVED_RF_PIPELINE is not None:
        return _SAVED_RF_PIPELINE
    if not SAVED_RF_MODEL_PATH.exists():
        return None
    try:
        data = joblib.load(SAVED_RF_MODEL_PATH)
    except Exception as exc:  # noqa: BLE001
        _SAVED_RF_LOAD_ERROR = f"saved model could not be loaded from {SAVED_RF_MODEL_PATH}: {exc}"
        return None
    _SAVED_RF_PIPELINE = data.get("pipeline")
    if _SAVED_RF_PIPELINE is None:
        _SAVED_RF_LOAD_ERROR = f"saved model payload at {SAVED_RF_MODEL_PATH} did not include a pipeline"
    else:
        _SAVED_RF_LOAD_ERROR = ""
    return _SAVED_RF_PIPELINE


def load_saved_xgboost_pipeline():
    global _SAVED_XGBOOST_PIPELINE, _SAVED_XGBOOST_LOAD_ERROR
    if _SAVED_XGBOOST_PIPELINE is not None:
        return _SAVED_XGBOOST_PIPELINE
    if not SAVED_XGBOOST_MODEL_PATH.exists():
        return None
    try:
        data = joblib.load(SAVED_XGBOOST_MODEL_PATH)
    except Exception as exc:  # noqa: BLE001
        _SAVED_XGBOOST_LOAD_ERROR = f"saved model could not be loaded from {SAVED_XGBOOST_MODEL_PATH}: {exc}"
        return None
    _SAVED_XGBOOST_PIPELINE = data.get("pipeline")
    if _SAVED_XGBOOST_PIPELINE is None:
        _SAVED_XGBOOST_LOAD_ERROR = f"saved model payload at {SAVED_XGBOOST_MODEL_PATH} did not include a pipeline"
    else:
        _SAVED_XGBOOST_LOAD_ERROR = ""
    return _SAVED_XGBOOST_PIPELINE


def build_saved_rf_feature_row(
    *,
    latest_row: pd.Series,
    city_name: str,
    state_code: str,
    history: list[float],
    period_begin: pd.Timestamp,
) -> dict[str, float | str]:
    def row_num(name: str, default: float = 0.0) -> float:
        value = latest_row.get(name, default)
        try:
            if pd.isna(value):
                return float(default)
            return float(value)
        except Exception:  # noqa: BLE001
            return float(default)

    lag_1 = float(history[-1])
    lag_3 = float(history[-3] if len(history) >= 3 else history[-1])
    lag_6 = float(history[-6] if len(history) >= 6 else history[-1])
    lag_12 = float(history[-12] if len(history) >= 12 else history[-1])

    last_3 = np.asarray(history[-3:] if len(history) >= 3 else history, dtype=float)
    last_6 = np.asarray(history[-6:] if len(history) >= 6 else history, dtype=float)

    month = int(period_begin.month)
    year = int(period_begin.year)

    return {
        "year": year,
        "month": month,
        "month_sin": float(np.sin(2 * np.pi * month / 12.0)),
        "month_cos": float(np.cos(2 * np.pi * month / 12.0)),
        "city": city_name,
        "state_code": state_code,
        "median_list_price": row_num("median_list_price", lag_1),
        "homes_sold": row_num("homes_sold"),
        "new_listings": row_num("new_listings"),
        "pending_sales": row_num("pending_sales"),
        "inventory": row_num("inventory"),
        "months_of_supply": row_num("months_of_supply"),
        "median_dom": row_num("median_dom"),
        "avg_sale_to_list": row_num("avg_sale_to_list"),
        "sold_above_list": row_num("sold_above_list"),
        "price_drops": row_num("price_drops"),
        "off_market_in_two_weeks": row_num("off_market_in_two_weeks"),
        "sale_price_lag_1": lag_1,
        "sale_price_lag_3": lag_3,
        "sale_price_lag_6": lag_6,
        "sale_price_lag_12": lag_12,
        "sale_price_roll_mean_3": float(np.mean(last_3)),
        "sale_price_roll_mean_6": float(np.mean(last_6)),
        "sale_price_roll_std_3": float(np.std(last_3, ddof=1)) if len(last_3) > 1 else 0.0,
    }


def build_saved_xgboost_feature_row(
    *,
    latest_row: pd.Series,
    city_name: str,
    state_code: str,
    history: list[float],
    period_begin: pd.Timestamp,
) -> dict[str, float | str]:
    return build_saved_rf_feature_row(
        latest_row=latest_row,
        city_name=city_name,
        state_code=state_code,
        history=history,
        period_begin=period_begin,
    )


def forecast_xgboost(
    *,
    city_df: pd.DataFrame,
    series_df: pd.DataFrame,
    values: np.ndarray,
    horizon_months: int,
    **_: object,
) -> np.ndarray:
    del series_df
    pipeline = load_saved_xgboost_pipeline()
    if pipeline is None:
        raise FileNotFoundError(
            f"Saved model not found at {SAVED_XGBOOST_MODEL_PATH}. "
            "Train it first with: python src/xgboost_regressor.py"
        )

    latest_row = city_df.sort_values("period_begin").iloc[-1]
    city_name = clean_text(latest_row.get("city", "")) or clean_text(latest_row.get("city_name", ""))
    state_code = clean_text(latest_row.get("state_code", "")).upper() or clean_text(latest_row.get("state_code_norm", "")).upper()
    if not city_name or not state_code:
        raise ValueError("City/state values are required to run the saved XGBoost model.")

    history = values.astype(float).tolist()
    forecasts: list[float] = []
    next_period = pd.Timestamp(latest_row["period_begin"]) + pd.offsets.MonthBegin(1)

    for _ in range(horizon_months):
        feature_row = build_saved_xgboost_feature_row(
            latest_row=latest_row,
            city_name=city_name,
            state_code=state_code,
            history=history,
            period_begin=next_period,
        )
        prediction = float(pipeline.predict(pd.DataFrame([feature_row]))[0])
        forecasts.append(prediction)
        history.append(prediction)
        next_period = next_period + pd.offsets.MonthBegin(1)

    return np.asarray(forecasts, dtype=float)


def forecast_seasonal_naive(
    *,
    series_df: pd.DataFrame,
    values: np.ndarray,
    horizon_months: int,
    season_length: int = 12,
    **_: object,
) -> np.ndarray:
    del series_df
    history = values.astype(float).tolist()
    forecasts: list[float] = []
    season_length = max(1, min(season_length, len(history)))
    for _ in range(horizon_months):
        next_value = float(history[-season_length]) if len(history) >= season_length else float(history[-1])
        forecasts.append(next_value)
        history.append(next_value)
    return np.asarray(forecasts, dtype=float)


def run_model_forecast(city_df: pd.DataFrame, series_df: pd.DataFrame, values: np.ndarray, horizon_months: int, model_name: str) -> np.ndarray:
    normalized = normalize_model_name(model_name)
    config = PREDICTION_MODEL_CONFIGS[normalized]
    method_name = clean_text(config.get("method"))
    runner = globals().get(method_name)
    if not callable(runner):
        raise ValueError(f"Configured method {method_name!r} for model {normalized!r} was not found.")
    return runner(
        city_df=city_df,
        series_df=series_df,
        values=values,
        horizon_months=horizon_months,
        **dict(config.get("method_kwargs", {})),
    )


def build_prediction_frame(
    city_name: str,
    state_code: str,
    property_type: str,
    series_df: pd.DataFrame,
    forecast_values: np.ndarray,
    model_name: str,
    target_months: Sequence[object] | None = None,
) -> tuple[pd.DataFrame, dict[str, object]]:
    normalized_model_name = normalize_model_name(model_name)
    source_last_period = pd.Timestamp(series_df["period_begin"].max()).to_period("M").to_timestamp()
    source_last_period_key = source_last_period.strftime("%Y-%m-%d")
    start_date = source_last_period + pd.offsets.MonthBegin(1)
    forecast_times = pd.date_range(start=start_date, periods=len(forecast_values), freq="MS")
    generated_at = pd.Timestamp.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC")

    historical_by_month = {
        pd.Timestamp(row.period_begin).to_period("M").to_timestamp(): float(row.median_sale_price)
        for row in series_df[["period_begin", "median_sale_price"]].itertuples(index=False)
        if pd.notna(row.period_begin) and np.isfinite(float(row.median_sale_price))
    }
    forecast_by_month = {
        pd.Timestamp(month).to_period("M").to_timestamp(): float(value)
        for month, value in zip(forecast_times, forecast_values.astype(float))
        if np.isfinite(float(value))
    }
    yoy_values: list[float] = []
    for month, value in zip(forecast_times, forecast_values.astype(float)):
        month_key = pd.Timestamp(month).to_period("M").to_timestamp()
        prior_year_key = (month_key - pd.DateOffset(months=12)).to_period("M").to_timestamp()
        prior_value = forecast_by_month.get(prior_year_key, historical_by_month.get(prior_year_key, np.nan))
        yoy_values.append(float(value / prior_value - 1.0) if np.isfinite(prior_value) and abs(prior_value) > 1e-9 else np.nan)

    predictions_df = pd.DataFrame(
        {
            "city": city_name,
            "state_code": state_code,
            "property_type": property_type,
            "prediction_date": forecast_times.strftime("%Y-%m-%d"),
            "predicted_median_sale_price": np.round(forecast_values.astype(float), 2),
            "predicted_median_sale_price_yoy": np.round(np.asarray(yoy_values, dtype=float), 6),
            "model_name": normalized_model_name,
            "is_prediction": True,
            "source_last_period": source_last_period_key,
            "generated_at": generated_at,
        }
    )

    requested_months = normalize_target_months(target_months)
    if requested_months:
        predictions_df = predictions_df[predictions_df["prediction_date"].isin(requested_months)].copy()
        missing_months = sorted(set(requested_months) - set(predictions_df["prediction_date"].astype(str)))
        if missing_months:
            raise ValueError(
                "Target month is outside the generated forecast range: " + ", ".join(missing_months)
            )

    metadata = {
        "city": city_name,
        "state_code": state_code,
        "property_type": property_type,
        "source_last_period": source_last_period_key,
        "observations": int(len(series_df)),
        "model_name": normalized_model_name,
        "model_label": model_label(normalized_model_name),
        "target_months": predictions_df["prediction_date"].astype(str).tolist(),
    }
    return predictions_df.reset_index(drop=True), metadata

def predict_future_prices(
    city_df: pd.DataFrame,
    horizon_months: int,
    model_name: str = DEFAULT_MODEL_NAME,
    target_months: Sequence[object] | None = None,
) -> tuple[pd.DataFrame, dict[str, object]]:
    normalized_model_name = normalize_model_name(model_name)
    city_name, state_code, property_type, series_df, values = model_metadata_base(city_df)
    forecast_values = run_model_forecast(city_df, series_df, values, horizon_months, normalized_model_name)
    return build_prediction_frame(
        city_name,
        state_code,
        property_type,
        series_df,
        forecast_values,
        normalized_model_name,
        target_months=target_months,
    )


STATEWIDE_CITY_LABEL = "(Statewide)"


def build_statewide_city_dataframe(
    df: pd.DataFrame, state_code: str, property_type: str | None
) -> pd.DataFrame:
    state_code_clean = clean_text(state_code).upper()
    if not state_code_clean:
        raise ValueError("State code is required for statewide prediction.")
    sub = df[df["state_code_norm"].astype(str).str.strip().str.upper() == state_code_clean].copy()
    if sub.empty:
        raise ValueError(f"No city-level data found for {state_code_clean} in the input dataset.")
    if property_type:
        property_clean = clean_text(property_type)
        sub = sub[sub["property_type_norm"].astype(str).str.strip() == property_clean].copy()
    if sub.empty:
        raise ValueError(
            f"No data for {state_code_clean} with property_type={clean_text(property_type)!r}."
        )
    grouped = sub.groupby("period_begin", as_index=False).median(numeric_only=True)
    ptn = (
        clean_text(property_type)
        if property_type
        else clean_text(sub["property_type_norm"].astype(str).str.strip().iloc[0] or "Unknown")
    )
    n = len(grouped)
    grouped["city_name"] = STATEWIDE_CITY_LABEL
    grouped["state_code_norm"] = state_code_clean
    grouped["property_type_norm"] = ptn
    grouped["state_code"] = state_code_clean
    if "city" in df.columns:
        grouped["city"] = STATEWIDE_CITY_LABEL
    grouped = grouped.sort_values("period_begin").reset_index(drop=True)
    if n < 3:
        raise ValueError(
            f"Statewide {state_code_clean} has only {n} month(s) after aggregation. "
            "Need at least 3 to forecast."
        )
    return grouped


def filter_city_data(df: pd.DataFrame, city: str, state_code: str, property_type: str | None = None) -> pd.DataFrame:
    if clean_text(city) == STATEWIDE_CITY_LABEL:
        return build_statewide_city_dataframe(df, state_code=state_code, property_type=property_type)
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
                "city",
                "state_code",
                "property_type",
                "prediction_date",
                "predicted_median_sale_price",
                "predicted_median_sale_price_yoy",
                "model_name",
                "is_prediction",
                "source_last_period",
                "generated_at",
            ]
        )

    existing = pd.read_csv(output)
    existing = normalize_columns(existing)
    for column in ["city", "state_code", "property_type", "prediction_date", "model_name", "source_last_period", "generated_at"]:
        if column not in existing.columns:
            existing[column] = ""
    if "predicted_median_sale_price" not in existing.columns:
        existing["predicted_median_sale_price"] = np.nan
    if "predicted_median_sale_price_yoy" not in existing.columns:
        existing["predicted_median_sale_price_yoy"] = np.nan
    if "is_prediction" not in existing.columns:
        existing["is_prediction"] = True
    return existing


def write_prediction_csv(df: pd.DataFrame, output_path: str | Path) -> Path:
    output = Path(output_path).expanduser().resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    ordered_cols = [
        "city",
        "state_code",
        "property_type",
        "prediction_date",
        "predicted_median_sale_price",
        "predicted_median_sale_price_yoy",
        "model_name",
        "is_prediction",
        "source_last_period",
        "generated_at",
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

    existing = existing.copy()
    existing_keys = {
        (
            clean_text(row["city"]).casefold(),
            clean_text(row["state_code"]).upper(),
            clean_text(row["property_type"]),
            normalize_month_key(row["prediction_date"]),
            clean_text(row["model_name"]).lower().replace("-", "_").replace(" ", "_"),
        )
        for _, row in existing.iterrows()
    }

    incoming_key_list = [
        (
            clean_text(row["city"]).casefold(),
            clean_text(row["state_code"]).upper(),
            clean_text(row["property_type"]),
            normalize_month_key(row["prediction_date"]),
            clean_text(row["model_name"]).lower().replace("-", "_").replace(" ", "_"),
        )
        for _, row in predictions_df.iterrows()
    ]
    incoming_keys = set(incoming_key_list)
    if len(incoming_keys) != len(incoming_key_list):
        raise ValueError("Duplicate prediction rows were generated for the same city, month, and model.")

    conflicts = sorted(existing_keys & incoming_keys, key=lambda item: (item[3], item[4], item[1], item[0]))
    if conflicts:
        shown = [f"{model} for {period}" for _, _, _, period, model in conflicts[:5]]
        extra = f" and {len(conflicts) - len(shown)} more" if len(conflicts) > len(shown) else ""
        raise ValueError(
            "Prediction already exists for " + ", ".join(shown) + extra +
            ". Delete the existing prediction before generating it again."
        )

    combined = pd.concat([existing, predictions_df], ignore_index=True)
    return write_prediction_csv(combined, output_path)

def delete_predictions(
    output_path: str | Path,
    city: str,
    state_code: str,
    property_type: str | None = None,
    prediction_date: str | None = None,
) -> int:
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
    if prediction_date:
        target_month = normalize_month_key(prediction_date)
        mask &= existing["prediction_date"].map(normalize_month_key) == target_month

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
    target_months: Sequence[object] | None = None,
) -> dict[str, object]:
    input_resolved = resolve_input_path(str(input_path) if input_path else None)
    df = load_housing_data(input_resolved)
    city_df = filter_city_data(df, city=city, state_code=state_code, property_type=property_type)

    normalized_targets = normalize_target_months(target_months)
    if normalized_targets:
        _, _, _, series_df, _ = model_metadata_base(city_df)
        source_last_period = pd.Timestamp(series_df["period_begin"].max()).to_period("M").to_timestamp()
        required_horizon = max(
            int((pd.Timestamp(month).to_period("M") - source_last_period.to_period("M")).n)
            for month in normalized_targets
        )
        if required_horizon < 1:
            raise ValueError("Target prediction months must be after the latest available Redfin month.")
        horizon_months = max(int(horizon_months), required_horizon)

    predictions_df, metadata = predict_future_prices(
        city_df,
        horizon_months=horizon_months,
        model_name=model_name,
        target_months=normalized_targets or None,
    )
    if predictions_df.empty:
        raise ValueError("No prediction rows were generated for the requested months.")

    output_resolved = upsert_predictions(output_path, predictions_df)
    ordered_predictions = predictions_df.sort_values("prediction_date").to_dict(orient="records")
    first_prediction = ordered_predictions[0]
    return {
        "saved_to": str(output_resolved),
        "prediction_count": int(len(predictions_df)),
        "predictions": [
            {key: (value.item() if hasattr(value, "item") else value) for key, value in row.items()}
            for row in ordered_predictions
        ],
        "prediction": {
            key: (value.item() if hasattr(value, "item") else value)
            for key, value in first_prediction.items()
        },
        "metadata": metadata,
    }



def generate_city_predictions_for_models(
    input_path: str | Path | None,
    output_path: str | Path,
    city: str,
    state_code: str,
    property_type: str | None = None,
    horizon_months: int = DEFAULT_HORIZON_MONTHS,
    model_names: Iterable[str] | None = None,
    target_months: Sequence[object] | None = None,
) -> dict[str, object]:
    resolved_model_names: list[str] = []
    seen: set[str] = set()
    for model_name in (model_names or [DEFAULT_MODEL_NAME]):
        if not clean_text(model_name):
            continue
        normalized = normalize_model_name(model_name)
        if normalized in seen:
            continue
        seen.add(normalized)
        resolved_model_names.append(normalized)
    if not resolved_model_names:
        resolved_model_names = [normalize_model_name(DEFAULT_MODEL_NAME)]

    results: list[dict[str, object]] = []
    for model_name in resolved_model_names:
        results.append(generate_city_predictions(
            input_path=input_path,
            output_path=output_path,
            city=city,
            state_code=state_code,
            property_type=property_type,
            horizon_months=horizon_months,
            model_name=model_name,
            target_months=target_months,
        ))

    all_predictions: list[dict[str, object]] = []
    for result in results:
        generated = result.get("predictions")
        if isinstance(generated, list):
            all_predictions.extend(generated)
        elif result.get("prediction"):
            all_predictions.append(result["prediction"])

    return {
        "saved_to": str(results[-1]["saved_to"]),
        "prediction_count": len(all_predictions),
        "model_count": len(results),
        "predictions": all_predictions,
        "metadata": [result.get("metadata", {}) for result in results],
    }

def run_predictions(
    df: pd.DataFrame,
    horizon_months: int,
    model_name: str = DEFAULT_MODEL_NAME,
) -> tuple[pd.DataFrame, list[str]]:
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
