#!/usr/bin/env python3

from __future__ import annotations

from pathlib import Path
import re
import pandas as pd


PROPERTY_TYPE = "Single Family Residential"
START_DATE = None            # example: "2024-01-01"
END_DATE = None              # example: "2026-03-01"
CHUNKSIZE = 100_000
OUTPUT_FILE = "redfin_weekly_data.csv"

# Cities to pull data for
# Example: CITY_TARGETS = [ ("New York", "NY") ]
CITY_TARGETS = [
    ("New York", "NY"),
    ("Atlanta", "GA"),
    ("Mobile", "AL"),
]

MONTHLY_REGION_TYPE_COL = "region_type"
MONTHLY_REGION_TYPE_VALUE = "place"
MONTHLY_CITY_COL = "city"
MONTHLY_STATE_CODE_COL = "state_code"
MONTHLY_PROPERTY_TYPE_COL = "property_type"
MONTHLY_PARENT_METRO_COL = "parent_metro_region"
MONTHLY_PERIOD_BEGIN_COL = "period_begin"

WEEKLY_REGION_TYPE_COL = "region_type"
WEEKLY_REGION_TYPE_VALUE = "metro"
WEEKLY_REGION_COL = "region_name"
WEEKLY_PERIOD_BEGIN_COL = "period_begin"
WEEKLY_PERIOD_END_COL = "period_end"

MONTHLY_CITY_URL = (
    "https://redfin-public-data.s3.us-west-2.amazonaws.com/"
    "redfin_market_tracker/city_market_tracker.tsv000.gz"
)

WEEKLY_URL = (
    "https://redfin-public-data.s3.us-west-2.amazonaws.com/"
    "redfin_covid19/weekly_housing_market_data_most_recent.tsv000.gz"
)

def normalize_text(value: object) -> str:
    if pd.isna(value):
        return ""
    
    return str(value).strip().casefold()

def normalize_region_name(value: object) -> str:
    text = normalize_text(value)
    text = text.replace("–", "-")
    text = text.replace("—", "-")
    text = " ".join(text.split()).strip()

    suffixes = [
        " metropolitan statistical area",
        " metropolitan area",
        " metro area",
        " metro",
        " msa",
    ]

    for suffix in suffixes:
        if text.endswith(suffix):
            text = text[: -len(suffix)].strip()

    text = re.sub(r"[,\s]+$", "", text).strip()

    return text

def apply_date_filter(
    df: pd.DataFrame,
    date_begin_col: str,
    start_date: str | None,
    end_date: str | None,
) -> pd.DataFrame:
    if not start_date and not end_date:
        return df

    period = pd.to_datetime(df[date_begin_col], errors="coerce")

    if start_date:
        df = df[period >= pd.to_datetime(start_date)]
        period = pd.to_datetime(df[date_begin_col], errors="coerce")

    if end_date:
        df = df[period <= pd.to_datetime(end_date)]

    return df

def load_city_to_metro_mapping() -> pd.DataFrame:
    target_keys = {
        (normalize_text(city), normalize_text(state_code))
        for city, state_code in CITY_TARGETS
    }

    matches = []

    read_kwargs = {
        "sep": "\t",
        "compression": "gzip",
        "chunksize": CHUNKSIZE,
        "dtype": str,
        "low_memory": False,
    }

    for chunk in pd.read_csv(MONTHLY_CITY_URL, **read_kwargs):
        chunk.columns = [c.strip().lower() for c in chunk.columns]

        required_cols = {
            MONTHLY_REGION_TYPE_COL,
            MONTHLY_CITY_COL,
            MONTHLY_STATE_CODE_COL,
            MONTHLY_PARENT_METRO_COL,
        }

        missing = required_cols - set(chunk.columns)

        if missing:
            raise KeyError(
                f"Expected monthly columns were not found. Missing: {sorted(missing)}"
            )

        chunk = chunk[
            chunk[MONTHLY_REGION_TYPE_COL].astype(str).str.strip().str.casefold()
            == MONTHLY_REGION_TYPE_VALUE.casefold()
        ]

        if MONTHLY_PROPERTY_TYPE_COL in chunk.columns:
            chunk = chunk[
                chunk[MONTHLY_PROPERTY_TYPE_COL].astype(str).str.strip().str.casefold()
                == PROPERTY_TYPE.casefold()
            ]

        city_keys = list(
            zip(
                chunk[MONTHLY_CITY_COL].map(normalize_text),
                chunk[MONTHLY_STATE_CODE_COL].map(normalize_text),
            )
        )

        chunk = chunk[[key in target_keys for key in city_keys]]

        if not chunk.empty:
            keep_cols = [
                MONTHLY_CITY_COL,
                MONTHLY_STATE_CODE_COL,
                MONTHLY_PARENT_METRO_COL,
            ]
            if MONTHLY_PERIOD_BEGIN_COL in chunk.columns:
                keep_cols.append(MONTHLY_PERIOD_BEGIN_COL)

            matches.append(chunk[keep_cols].copy())

    if not matches:
        raise ValueError(
            "None of the requested cities were found in the Redfin monthly city file."
        )

    out = pd.concat(matches, ignore_index=True)

    out["city_norm"] = out[MONTHLY_CITY_COL].map(normalize_text)
    out["state_code_norm"] = out[MONTHLY_STATE_CODE_COL].map(normalize_text)

    if MONTHLY_PERIOD_BEGIN_COL in out.columns:
        out["period_begin_dt"] = pd.to_datetime(
            out[MONTHLY_PERIOD_BEGIN_COL], errors="coerce"
        )
        out = out.sort_values(
            ["city_norm", "state_code_norm", "period_begin_dt"],
            ascending=[True, True, False],
            kind="stable",
        )

    out = out.drop_duplicates(subset=["city_norm", "state_code_norm"], keep="first")

    out = out.rename(
        columns={
            MONTHLY_CITY_COL: "requested_city",
            MONTHLY_STATE_CODE_COL: "requested_state_code",
            MONTHLY_PARENT_METRO_COL: "metro_region",
        }
    )

    out["metro_region_norm"] = out["metro_region"].map(normalize_region_name)

    return out[
        [
            "requested_city",
            "requested_state_code",
            "metro_region",
            "metro_region_norm",
        ]
    ].reset_index(drop=True)

def load_weekly_metro_data(metro_regions: list[str]) -> pd.DataFrame:
    metro_keys = {normalize_region_name(x) for x in metro_regions if str(x).strip()}
    if not metro_keys:
        raise ValueError("No metro regions were supplied.")

    matches = []
    rows_seen = 0

    read_kwargs = {
        "sep": "\t",
        "compression": "gzip",
        "chunksize": CHUNKSIZE,
        "dtype": str,
        "low_memory": False,
    }

    for chunk in pd.read_csv(WEEKLY_URL, **read_kwargs):
        rows_seen += len(chunk)
        chunk.columns = [c.strip().lower() for c in chunk.columns]

        required_cols = {
            WEEKLY_REGION_TYPE_COL,
            WEEKLY_REGION_COL,
            WEEKLY_PERIOD_BEGIN_COL,
            WEEKLY_PERIOD_END_COL,
        }
        missing = required_cols - set(chunk.columns)
        if missing:
            raise KeyError(
                f"Expected weekly columns were not found. Missing: {sorted(missing)}"
            )

        chunk = chunk[
            chunk[WEEKLY_REGION_TYPE_COL].astype(str).str.strip().str.casefold()
            == WEEKLY_REGION_TYPE_VALUE.casefold()
        ]

        chunk["region_norm"] = chunk[WEEKLY_REGION_COL].map(normalize_region_name)
        chunk = chunk[chunk["region_norm"].isin(metro_keys)]
        chunk = apply_date_filter(chunk, WEEKLY_PERIOD_BEGIN_COL, START_DATE, END_DATE)

        if not chunk.empty:
            chunk = chunk.copy()
            chunk["region"] = chunk[WEEKLY_REGION_COL]
            chunk["period_begin"] = chunk[WEEKLY_PERIOD_BEGIN_COL]
            chunk["period_end"] = chunk[WEEKLY_PERIOD_END_COL]
            chunk["property_type"] = PROPERTY_TYPE

            matches.append(chunk)

    if not matches:
        raise ValueError("No weekly metro rows matched the requested metros.")

    out = pd.concat(matches, ignore_index=True)
    print(f"Weekly rows scanned: {rows_seen:,}")

    return out

if __name__ == "__main__":
    city_to_metro = load_city_to_metro_mapping()
    weekly = load_weekly_metro_data(city_to_metro["metro_region"].dropna().tolist())

    out = weekly.merge(
        city_to_metro,
        left_on="region_norm",
        right_on="metro_region_norm",
        how="inner",
    )

    preferred_front = [
        "requested_city",
        "requested_state_code",
        "metro_region",
        "region_type",
        "region",
        "property_type",
        "period_begin",
        "period_end",
    ]

    existing_front = [c for c in preferred_front if c in out.columns]
    remaining = [c for c in out.columns if c not in existing_front]
    out = out[existing_front + remaining]

    sort_cols = [
        c for c in ["requested_state_code", "requested_city", "period_begin"]
        if c in out.columns
    ]
    if sort_cols:
        out = out.sort_values(sort_cols, kind="stable")

    output_path = Path(OUTPUT_FILE)
    out.to_csv(output_path, index=False)

    print(f"Property type:    {PROPERTY_TYPE}")
    print(f"Requested cities: {len(CITY_TARGETS)}")
    print(f"Resolved metros:  {city_to_metro['metro_region'].nunique()}")
    print(f"Rows saved:       {len(out):,}")
    print(f"Saved to:         {output_path.resolve()}")