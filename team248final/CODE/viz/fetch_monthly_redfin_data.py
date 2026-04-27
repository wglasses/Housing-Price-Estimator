#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path
from typing import Callable

import pandas as pd

SCRIPT_DIR = Path(__file__).resolve().parent
DATA_DIR = SCRIPT_DIR / "data"

REGION_TYPE = "city"  # Redfin city rows are stored as region_type=place.
PROPERTY_TYPE = "Single Family Residential"
SEASONALLY_ADJUSTED = None
START_DATE = "2013-01-01"
END_DATE = None
CHUNKSIZE = 100_000
OUTPUT_FILE = DATA_DIR / "redfin_monthly_data.csv"
CITY_REFERENCE_FILE = DATA_DIR / "us-cities-top-1k.csv"

REGION_URLS = {
    "national": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/us_national_market_tracker.tsv000.gz",
    "state": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/state_market_tracker.tsv000.gz",
    "county": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/county_market_tracker.tsv000.gz",
    "city": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/city_market_tracker.tsv000.gz",
    "zip_code": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/zip_code_market_tracker.tsv000.gz",
    "neighborhood": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/neighborhood_market_tracker.tsv000.gz",
}

STATE_NAME_TO_CODE = {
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
    "washington": "WA", "west virginia": "WV", "wisconsin": "WI", "wyoming": "WY", "puerto rico": "PR",
}

ProgressCallback = Callable[[dict[str, object]], None]


def normalize_text(value: object) -> str:
    if pd.isna(value):
        return ""
    return str(value).strip().casefold()


def clean_text(value: object) -> str:
    if pd.isna(value):
        return ""
    return str(value or "").replace("\ufeff", "").strip()


def normalize_state_code(raw_code: object, raw_name: object = "") -> str:
    code = clean_text(raw_code).upper()
    if len(code) == 2 and code.isalpha():
        return code
    return STATE_NAME_TO_CODE.get(clean_text(raw_name).casefold(), "")


def load_city_targets(city_reference_file: str | Path = CITY_REFERENCE_FILE) -> set[tuple[str, str]]:
    path = Path(city_reference_file)
    if not path.exists():
        raise FileNotFoundError(
            f"City reference file not found: {path}. Place us-cities-top-1k.csv in the data folder."
        )

    ref = pd.read_csv(path, dtype=str)
    ref.columns = [clean_text(col).lower() for col in ref.columns]

    city_col = next((col for col in ["city", "city_name", "name"] if col in ref.columns), None)
    if not city_col:
        raise ValueError("City reference file must include a city column.")

    state_code_col = next((col for col in ["state_code", "state_id", "stusps"] if col in ref.columns), None)
    state_name_col = next((col for col in ["state", "state_name"] if col in ref.columns), None)
    if not state_code_col and not state_name_col:
        raise ValueError("City reference file must include state_code/state_id or state/state_name.")

    targets: set[tuple[str, str]] = set()
    for _, row in ref.iterrows():
        city = normalize_text(row.get(city_col))
        state_code = normalize_state_code(row.get(state_code_col, "") if state_code_col else "", row.get(state_name_col, "") if state_name_col else "")
        if city and state_code:
            targets.add((city, normalize_text(state_code)))
    if not targets:
        raise ValueError("No usable city/state targets were found in the city reference file.")
    return targets


def _matches_adjusted(value: object, wanted: str) -> bool:
    val = normalize_text(value)
    true_vals = {"t", "true", "1", "yes", "y"}
    false_vals = {"f", "false", "0", "no", "n"}
    if wanted in true_vals:
        return val in true_vals
    if wanted in false_vals:
        return val in false_vals
    return False


def filter_chunk(
    chunk: pd.DataFrame,
    *,
    region_type: str,
    property_type: str | None,
    seasonally_adjusted: str | None,
    start_date: str | None,
    end_date: str | None,
    city_targets: set[tuple[str, str]] | None,
) -> pd.DataFrame:
    chunk = chunk.copy()
    chunk.columns = [clean_text(c).lower() for c in chunk.columns]

    data_region_type = "place" if region_type == "city" else region_type
    if "region_type" in chunk.columns:
        chunk = chunk[chunk["region_type"].astype(str).str.strip().str.casefold() == data_region_type]

    if property_type and "property_type" in chunk.columns:
        chunk = chunk[chunk["property_type"].astype(str).str.strip().str.casefold() == property_type.strip().casefold()]

    if seasonally_adjusted is not None and "is_seasonally_adjusted" in chunk.columns:
        wanted = seasonally_adjusted.strip().casefold()
        chunk = chunk[chunk["is_seasonally_adjusted"].map(lambda value: _matches_adjusted(value, wanted))]

    if region_type == "city":
        if not {"city", "state_code"}.issubset(chunk.columns):
            raise KeyError("Expected city and state_code columns were not found in the Redfin city file.")
        if city_targets is None:
            raise ValueError("city_targets is required when region_type='city'.")
        city_keys = zip(chunk["city"].map(normalize_text), chunk["state_code"].map(normalize_text))
        chunk = chunk[[key in city_targets for key in city_keys]]

    if start_date or end_date:
        if "period_begin" not in chunk.columns:
            raise KeyError("Expected period_begin column was not found.")
        period = pd.to_datetime(chunk["period_begin"], errors="coerce")
        if start_date:
            chunk = chunk[period >= pd.to_datetime(start_date)]
            period = pd.to_datetime(chunk["period_begin"], errors="coerce")
        if end_date:
            chunk = chunk[period <= pd.to_datetime(end_date)]

    return chunk


def latest_period_from_frame(df: pd.DataFrame) -> str:
    if "period_begin" not in df.columns or df.empty:
        return ""
    periods = pd.to_datetime(df["period_begin"], errors="coerce")
    if periods.notna().any():
        return periods.max().to_period("M").to_timestamp().strftime("%Y-%m-%d")
    return ""


def month_key(value: object) -> str:
    text = clean_text(value)
    if not text:
        return ""
    parsed = pd.to_datetime(text, errors="coerce")
    if pd.isna(parsed):
        return ""
    return pd.Timestamp(parsed).to_period("M").to_timestamp().strftime("%Y-%m-%d")


def add_months(month: str, offset: int) -> str:
    key = month_key(month)
    if not key:
        return ""
    return (pd.Timestamp(key) + pd.DateOffset(months=offset)).strftime("%Y-%m-%d")


def latest_period_from_csv(path: str | Path) -> str:
    csv_path = Path(path)
    if not csv_path.exists() or csv_path.stat().st_size == 0:
        return ""
    try:
        periods = pd.read_csv(csv_path, usecols=["period_begin"], dtype=str)
    except Exception:  # noqa: BLE001
        return ""
    return latest_period_from_frame(periods)


def target_key_frame(frame: pd.DataFrame) -> pd.Series:
    if not {"city", "state_code"}.issubset(frame.columns):
        return pd.Series([], dtype=str)
    return frame["city"].map(normalize_text) + "||" + frame["state_code"].map(normalize_text)


def check_latest_available_period(
    *,
    region_type: str = REGION_TYPE,
    property_type: str | None = PROPERTY_TYPE,
    seasonally_adjusted: str | None = SEASONALLY_ADJUSTED,
    chunksize: int = CHUNKSIZE,
) -> dict[str, object]:
    """Stream the Redfin public file enough to determine the newest available month."""
    region_type = region_type.strip().lower()
    if region_type not in REGION_URLS:
        raise ValueError(f"Unsupported REGION_TYPE: {region_type}")

    url = REGION_URLS[region_type]
    rows_seen = 0
    latest_period = ""
    wanted_cols = {"period_begin", "region_type", "property_type", "is_seasonally_adjusted"}

    read_kwargs = {
        "sep": "\t",
        "compression": "gzip",
        "chunksize": chunksize,
        "dtype": str,
        "low_memory": False,
        "usecols": lambda col: clean_text(col).lower() in wanted_cols,
    }

    for chunk in pd.read_csv(url, **read_kwargs):
        rows_seen += len(chunk)
        filtered = filter_chunk(
            chunk,
            region_type=region_type,
            property_type=property_type,
            seasonally_adjusted=seasonally_adjusted,
            start_date=None,
            end_date=None,
            city_targets=None if region_type != "city" else set(),
        ) if region_type != "city" else chunk

        filtered.columns = [clean_text(c).lower() for c in filtered.columns]
        data_region_type = "place" if region_type == "city" else region_type
        if "region_type" in filtered.columns:
            filtered = filtered[filtered["region_type"].astype(str).str.strip().str.casefold() == data_region_type]
        if property_type and "property_type" in filtered.columns:
            filtered = filtered[filtered["property_type"].astype(str).str.strip().str.casefold() == property_type.strip().casefold()]
        if seasonally_adjusted is not None and "is_seasonally_adjusted" in filtered.columns:
            wanted = seasonally_adjusted.strip().casefold()
            filtered = filtered[filtered["is_seasonally_adjusted"].map(lambda value: _matches_adjusted(value, wanted))]

        chunk_latest = latest_period_from_frame(filtered)
        if chunk_latest and chunk_latest > latest_period:
            latest_period = chunk_latest

    return {"source_url": url, "latest_period": latest_period, "rows_scanned": int(rows_seen)}


def fetch_monthly_redfin_data(
    *,
    output_file: str | Path = OUTPUT_FILE,
    city_reference_file: str | Path = CITY_REFERENCE_FILE,
    region_type: str = REGION_TYPE,
    property_type: str | None = PROPERTY_TYPE,
    seasonally_adjusted: str | None = SEASONALLY_ADJUSTED,
    start_date: str | None = START_DATE,
    end_date: str | None = END_DATE,
    chunksize: int = CHUNKSIZE,
    progress_callback: ProgressCallback | None = None,
    incremental_after: str | None = None,
) -> dict[str, object]:
    region_type = region_type.strip().lower()
    if region_type not in REGION_URLS:
        raise ValueError(f"Unsupported REGION_TYPE: {region_type}")
    if region_type == "metro":
        raise ValueError("Metro is not allowed based on your requirement.")
    if region_type != "city":
        raise ValueError("This app fetcher is intentionally scoped to city-level Redfin data.")

    city_targets = load_city_targets(city_reference_file)
    city_target_keys = {f"{city}||{state}" for city, state in city_targets}
    incremental_after_key = month_key(incremental_after)
    effective_start_date = start_date
    if incremental_after_key:
        effective_start_date = add_months(incremental_after_key, 1)

    url = REGION_URLS[region_type]
    matches: list[pd.DataFrame] = []
    rows_seen = 0
    rows_kept = 0
    fetched_city_keys: set[str] = set()
    latest_period_in_batch = ""

    read_kwargs = {
        "sep": "\t",
        "compression": "gzip",
        "chunksize": chunksize,
        "dtype": str,
        "low_memory": False,
    }

    for chunk_index, chunk in enumerate(pd.read_csv(url, **read_kwargs), start=1):
        rows_seen += len(chunk)
        filtered = filter_chunk(
            chunk,
            region_type=region_type,
            property_type=property_type,
            seasonally_adjusted=seasonally_adjusted,
            start_date=effective_start_date,
            end_date=end_date,
            city_targets=city_targets,
        )
        if not filtered.empty:
            rows_kept += len(filtered)
            filtered_keys = set(target_key_frame(filtered).dropna().astype(str))
            fetched_city_keys.update(key for key in filtered_keys if key in city_target_keys)
            chunk_latest = latest_period_from_frame(filtered)
            if chunk_latest and chunk_latest > latest_period_in_batch:
                latest_period_in_batch = chunk_latest
            matches.append(filtered)

        if progress_callback:
            fetched_count = len(fetched_city_keys)
            target_count = len(city_targets)
            progress_callback({
                "chunk": int(chunk_index),
                "rows_seen": int(rows_seen),
                "rows_kept": int(rows_kept),
                "city_target_count": int(target_count),
                "cities_fetched": int(fetched_count),
                "cities_remaining": int(max(0, target_count - fetched_count)),
                "city_fetch_percent": round((fetched_count / target_count) * 100, 1) if target_count else 0,
                "start_date": effective_start_date or "",
                "incremental_after": incremental_after_key or "",
                "latest_period_in_batch": latest_period_in_batch,
            })

    output_path = Path(output_file)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    if not matches:
        pd.DataFrame().to_csv(output_path, index=False)
        return {
            "region_type": region_type,
            "source_url": url,
            "rows_scanned": int(rows_seen),
            "rows_kept": 0,
            "saved_to": str(output_path.resolve()),
            "latest_period": "",
            "city_reference_file": str(Path(city_reference_file).resolve()),
            "city_target_count": int(len(city_targets)),
            "cities_fetched": 0,
            "city_fetch_percent": 0,
            "start_date": effective_start_date or "",
            "incremental_after": incremental_after_key or "",
            "no_new_rows": True,
        }

    out = pd.concat(matches, ignore_index=True)
    sort_cols = [c for c in ["state_code", "city", "region", "period_begin"] if c in out.columns]
    if sort_cols:
        out = out.sort_values(sort_cols, kind="stable")
    out.to_csv(output_path, index=False)

    latest_period = latest_period_from_frame(out)
    return {
        "region_type": region_type,
        "source_url": url,
        "rows_scanned": int(rows_seen),
        "rows_kept": int(rows_kept),
        "saved_to": str(output_path.resolve()),
        "latest_period": latest_period,
        "city_reference_file": str(Path(city_reference_file).resolve()),
        "city_target_count": int(len(city_targets)),
        "cities_fetched": int(len(fetched_city_keys)),
        "city_fetch_percent": round((len(fetched_city_keys) / len(city_targets)) * 100, 1) if city_targets else 0,
        "start_date": effective_start_date or "",
        "incremental_after": incremental_after_key or "",
        "no_new_rows": False,
    }


if __name__ == "__main__":
    result = fetch_monthly_redfin_data()
    print("Done.")
    print(f"Region type: {result['region_type']}")
    print(f"Source URL:  {result['source_url']}")
    print(f"Rows scanned: {result['rows_scanned']:,}")
    print(f"Rows kept:   {result['rows_kept']:,}")
    print(f"Latest period: {result['latest_period'] or 'Unknown'}")
    print(f"Saved to:    {result['saved_to']}")
