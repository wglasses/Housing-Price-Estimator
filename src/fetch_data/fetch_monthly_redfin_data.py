#!/usr/bin/env python3

from __future__ import annotations

from pathlib import Path
import pandas as pd


REGION_TYPE = "city"  # options: national, state, county, city, zip_code, neighborhood
PROPERTY_TYPE = "Single Family Residential"
SEASONALLY_ADJUSTED = None
START_DATE = None            # example: "2020-01-01"
END_DATE = None              # example: "2026-03-01"
CHUNKSIZE = 100_000
OUTPUT_FILE = "redfin_monthly_data.csv"

# Cities to pull data for
# Example: CITY_TARGETS = [ ("New York", "NY") ]
CITY_TARGETS = [
    ("New York", "NY"),
    ("Atlanta", "GA"),
    ("Mobile", "AL")
]

# States to pull data for
# Example: REGION_TARGETS = ["Alabama", "Texas"]
REGION_TARGETS = []

REGION_URLS = {
    "national": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/us_national_market_tracker.tsv000.gz",
    "state": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/state_market_tracker.tsv000.gz",
    "county": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/county_market_tracker.tsv000.gz",
    "city": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/city_market_tracker.tsv000.gz",
    "zip_code": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/zip_code_market_tracker.tsv000.gz",
    "neighborhood": "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/neighborhood_market_tracker.tsv000.gz",
}

def normalize_text(value: object) -> str:
    if pd.isna(value):
        return ""
    
    return str(value).strip().casefold()

def filter_chunk(
    chunk: pd.DataFrame,
    region_type: str,
    property_type: str | None,
    seasonally_adjusted: str | None,
    start_date: str | None,
    end_date: str | None,
) -> pd.DataFrame:
    chunk.columns = [c.strip().lower() for c in chunk.columns]

    data_region_type = "place" if region_type == "city" else region_type

    if "region_type" in chunk.columns:
        chunk = chunk[
            chunk["region_type"].astype(str).str.strip().str.casefold() == data_region_type
        ]

    if property_type and "property_type" in chunk.columns:
        chunk = chunk[
            chunk["property_type"].astype(str).str.strip().str.casefold()
            == property_type.strip().casefold()
        ]

    if seasonally_adjusted is not None and "is_seasonally_adjusted" in chunk.columns:
        wanted = seasonally_adjusted.strip().casefold()
        true_vals = {"t", "true", "1", "yes", "y"}
        false_vals = {"f", "false", "0", "no", "n"}

        def matches_adjusted(v: object) -> bool:
            val = normalize_text(v)

            if wanted in true_vals:
                return val in true_vals
            
            if wanted in false_vals:
                return val in false_vals
            
            return False

        chunk = chunk[chunk["is_seasonally_adjusted"].map(matches_adjusted)]

    if region_type == "city":
        if not {"city", "state_code"}.issubset(chunk.columns):
            raise KeyError("Expected city and state_code columns were not found.")

        city_keys = list(
            zip(
                chunk["city"].map(normalize_text),
                chunk["state_code"].map(normalize_text),
            )
        )

        target_keys = {
            (normalize_text(city), normalize_text(state))
            for city, state in CITY_TARGETS
        }

        chunk = chunk[[key in target_keys for key in city_keys]]

    elif region_type != "national":
        if "region" not in chunk.columns:
            raise KeyError("Expected region column was not found.")

        target_regions = {normalize_text(r) for r in REGION_TARGETS}
        chunk = chunk[chunk["region"].map(normalize_text).isin(target_regions)]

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

if __name__ == "__main__":
    region_type = REGION_TYPE.strip().lower()

    if region_type not in REGION_URLS:
        raise ValueError(f"Unsupported REGION_TYPE: {REGION_TYPE}")

    if region_type == "metro":
        raise ValueError("Metro is not allowed based on your requirement.")

    if region_type == "city" and not CITY_TARGETS:
        raise ValueError("CITY_TARGETS is empty.")

    if region_type not in {"city", "national"} and not REGION_TARGETS:
        raise ValueError("REGION_TARGETS is empty.")

    url = REGION_URLS[region_type]
    matches = []
    rows_seen = 0
    rows_kept = 0

    read_kwargs = {
        "sep": "\t",
        "compression": "gzip",
        "chunksize": CHUNKSIZE,
        "dtype": str,
        "low_memory": False,
    }

    for chunk in pd.read_csv(url, **read_kwargs):
        rows_seen += len(chunk)

        filtered = filter_chunk(
            chunk=chunk,
            region_type=region_type,
            property_type=PROPERTY_TYPE,
            seasonally_adjusted=SEASONALLY_ADJUSTED,
            start_date=START_DATE,
            end_date=END_DATE,
        )

        if not filtered.empty:
            rows_kept += len(filtered)
            matches.append(filtered)

    if not matches:
        print("No rows matched your filters.")
    else:
        out = pd.concat(matches, ignore_index=True)

        sort_cols = [c for c in ["state_code", "city", "region", "period_begin"] if c in out.columns]
        if sort_cols:
            out = out.sort_values(sort_cols, kind="stable")

        output_path = Path(OUTPUT_FILE)
        out.to_csv(output_path, index=False)

        print("Done.")
        print(f"Region type: {region_type}")
        print(f"Source URL:  {url}")
        print(f"Rows scanned: {rows_seen:,}")
        print(f"Rows kept:   {rows_kept:,}")
        print(f"Saved to:    {output_path.resolve()}")