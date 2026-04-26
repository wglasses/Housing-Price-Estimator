#!/usr/bin/env python3
"""Generate report SVG figures with in-sample baseline and per-city forecasts.

This script is stdlib-only and reads local project data.
"""

from __future__ import annotations

import csv
import html
import sys
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path

import pandas as pd


ROOT_DIR = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT_DIR / "reports" / "figures"
MONTHLY_DATA_CANDIDATES = [
    ROOT_DIR / "viz" / "data" / "redfin_monthly_data.csv",
    ROOT_DIR / "src" / "redfin_monthly_data.csv",
]
VIZ_DIR = ROOT_DIR / "viz"

FORECAST_MONTHS = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08"]
IN_SAMPLE_MONTHS = 8
BACKTEST_MONTHS = 6
BACKTEST_INCLUDE_MODELS = {
    "Random Forest",
    "XGBoost",
    "Linear Regression",
    "Seasonal Naive",
}

CITY_MODELS = {
    "Austin, TX": {
        "Hybrid Ensemble": [593356.71, 597774.62, 603488.21, 601147.66, 595903.27],
        "DLinear": [585447.12, 587838.62, 588580.75, 587558.06, 583733.31],
        "Linear Regression": [567084.63, 570590.13, 576107.63, 577585.74, 559035.89],
        "Random Forest": [592477.29, 597033.75, 602091.54, 609015.71, 611223.25],
        "XGBoost": [595654.56, 605187.31, 608035.06, 614936.38, 607514.31],
        "Seasonal Naive": [605000.00, 599000.00, 605000.00, 600000.00, 600000.00],
    },
    "New York, NY": {
        "Hybrid Ensemble": [805142.70, 809445.90, 815590.14, 810464.09, 813701.57],
        "DLinear": [824033.62, 828065.50, 830538.81, 830775.25, 832290.62],
        "Linear Regression": [814034.33, 818841.68, 824157.86, 815810.27, 815432.84],
        "Random Forest": [724804.67, 722249.00, 720885.33, 715678.33, 715042.67],
        "XGBoost": [720205.50, 727269.06, 721977.44, 711880.69, 717572.56],
        "Seasonal Naive": [792000.00, 795000.00, 820000.00, 812500.00, 825000.00],
    },
    "Los Angeles, CA": {
        "Hybrid Ensemble": [1243472.51, 1249215.45, 1273937.06, 1256974.18, 1230684.75],
        "DLinear": [1251032.50, 1260424.50, 1262725.75, 1260495.38, 1254555.75],
        "Linear Regression": [1199033.37, 1229029.99, 1246863.92, 1249852.61, 1210871.78],
        "Random Forest": [737294.67, 738709.33, 739072.67, 737566.00, 737162.67],
        "XGBoost": [749592.44, 756394.56, 754766.62, 741450.06, 748566.56],
        "Seasonal Naive": [1250000.00, 1220000.00, 1310000.00, 1265500.00, 1225000.00],
    },
    "Chicago, IL": {
        "Hybrid Ensemble": [344790.88, 347897.56, 359582.16, 353176.59, 356049.48],
        "DLinear": [348492.38, 352642.50, 355915.50, 355020.22, 353704.09],
        "Linear Regression": [346107.84, 354626.78, 365926.74, 367696.08, 362628.28],
        "Random Forest": [461300.13, 470287.20, 476803.54, 478444.26, 481340.91],
        "XGBoost": [492664.00, 509694.62, 514228.75, 511719.06, 505956.62],
        "Seasonal Naive": [350000.00, 350000.00, 368500.00, 350000.00, 365000.00],
    },
    "Houston, TX": {
        "Hybrid Ensemble": [369223.49, 371848.32, 373795.67, 371550.09, 363225.93],
        "DLinear": [366297.06, 368538.53, 369125.66, 368205.38, 368370.31],
        "Linear Regression": [361645.21, 367881.67, 377891.64, 375979.10, 377426.76],
        "Random Forest": [419662.28, 418818.06, 420371.94, 422451.75, 423153.57],
        "XGBoost": [464264.25, 470270.34, 479009.84, 475256.28, 467834.19],
        "Seasonal Naive": [360634.00, 360000.00, 389999.50, 365000.00, 373375.00],
    },
}

MODEL_COLORS = {
    "Actual (in-sample)": "#111827",
    "Hybrid Ensemble": "#0f766e",
    "DLinear": "#2563eb",
    "Linear Regression": "#7c3aed",
    "Random Forest": "#dc2626",
    "XGBoost": "#d97706",
    "Seasonal Naive": "#6b7280",
}


if str(VIZ_DIR) not in sys.path:
    sys.path.insert(0, str(VIZ_DIR))

import housing_pricing_estimator as hpe


def resolve_monthly_data_path() -> Path:
    for path in MONTHLY_DATA_CANDIDATES:
        if path.exists():
            return path
    return MONTHLY_DATA_CANDIDATES[0]


MONTHLY_DATA_PATH = resolve_monthly_data_path()


def month_text_to_date(text: str) -> date:
    return datetime.strptime(text, "%Y-%m").date().replace(day=1)


def date_to_month_text(d: date) -> str:
    return d.strftime("%Y-%m")


def money(value: float) -> str:
    return f"${value:,.0f}"


def slugify_city(city_label: str) -> str:
    text = city_label.lower().replace(",", "").replace(" ", "_")
    return "".join(ch for ch in text if ch.isalnum() or ch == "_")


def svg_text(x: float, y: float, text: str, size: int = 12, anchor: str = "middle", weight: str = "400") -> str:
    safe = html.escape(text)
    return (
        f'<text x="{x:.2f}" y="{y:.2f}" fill="#111827" font-size="{size}" '
        f'font-family="Segoe UI, Arial, sans-serif" text-anchor="{anchor}" font-weight="{weight}">{safe}</text>'
    )


def svg_line(x1: float, y1: float, x2: float, y2: float, stroke: str = "#374151", width: float = 1.4, dash: str | None = None) -> str:
    dash_text = f' stroke-dasharray="{dash}"' if dash else ""
    return (
        f'<line x1="{x1:.2f}" y1="{y1:.2f}" x2="{x2:.2f}" y2="{y2:.2f}" '
        f'stroke="{stroke}" stroke-width="{width}"{dash_text}/>'
    )


def svg_circle(cx: float, cy: float, r: float, fill: str) -> str:
    return f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r:.2f}" fill="{fill}"/>'


def axis_labels(min_value: float, max_value: float, count: int = 5) -> list[float]:
    if max_value <= min_value:
        return [min_value]
    step = (max_value - min_value) / (count - 1)
    return [min_value + i * step for i in range(count)]


def load_city_actual_series() -> dict[tuple[str, str], dict[str, float]]:
    series: dict[tuple[str, str], dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))

    with MONTHLY_DATA_PATH.open("r", newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if row.get("property_type") != "Single Family Residential":
                continue
            city = (row.get("city") or "").strip()
            state_code = (row.get("state_code") or "").strip()
            period_begin = (row.get("period_begin") or "")[:10]
            value_text = row.get("median_sale_price") or ""
            if not city or not state_code or not period_begin or not value_text:
                continue
            month_key = period_begin[:7]
            try:
                value = float(value_text)
            except ValueError:
                continue
            series[(city, state_code)][month_key].append(value)

    averaged: dict[tuple[str, str], dict[str, float]] = {}
    for key, month_values in series.items():
        averaged[key] = {
            month: sum(values) / len(values)
            for month, values in month_values.items()
            if values
        }
    return averaged


def get_in_sample_months(city_actual_map: dict[str, float]) -> list[str]:
    if not city_actual_map:
        return []
    first_forecast = month_text_to_date(FORECAST_MONTHS[0])
    prior_months = [m for m in city_actual_map if month_text_to_date(m) < first_forecast]
    prior_months = sorted(prior_months)
    return prior_months[-IN_SAMPLE_MONTHS:]


def city_df_for_label(all_df: pd.DataFrame, city_label: str) -> pd.DataFrame:
    city_name, state_code = [item.strip() for item in city_label.split(",")]
    return hpe.filter_city_data(
        all_df,
        city=city_name,
        state_code=state_code,
        property_type="Single Family Residential",
    )


def build_in_sample_backtest_predictions(all_df: pd.DataFrame) -> dict[str, dict[str, dict[str, float]]]:
    out: dict[str, dict[str, dict[str, float]]] = {}
    first_forecast = month_text_to_date(FORECAST_MONTHS[0])

    for city_label, model_forecasts in CITY_MODELS.items():
        city_df = city_df_for_label(all_df, city_label)
        series = hpe.make_regular_series(city_df, freq="monthly")
        month_keys = [pd.Timestamp(v).strftime("%Y-%m") for v in series["period_begin"].tolist()]
        test_months = [m for m in month_keys if month_text_to_date(m) < first_forecast][-BACKTEST_MONTHS:]
        model_month_values: dict[str, dict[str, float]] = {}

        city_name, state_code = [item.strip() for item in city_label.split(",")]

        for model_name in model_forecasts.keys():
            if model_name not in BACKTEST_INCLUDE_MODELS:
                continue

            normalized_model = hpe.normalize_model_name(model_name)
            predictions_for_model: dict[str, float] = {}
            for month_key in test_months:
                month_start = pd.Timestamp(f"{month_key}-01")
                train_df = city_df[city_df["period_begin"] < month_start].copy()
                if len(train_df) < 3:
                    continue
                try:
                    pred_df, _ = hpe.predict_future_prices(
                        train_df,
                        horizon_months=1,
                        model_name=normalized_model,
                    )
                    if pred_df.empty:
                        continue
                    next_month = str(pred_df.iloc[0]["prediction_date"])[:7]
                    if next_month != month_key:
                        continue
                    predictions_for_model[month_key] = float(pred_df.iloc[0]["predicted_median_sale_price"])
                except Exception as exc:  # noqa: BLE001
                    print(
                        f"Skipping in-sample point for {city_name}, {state_code}, model {model_name}, month {month_key}: {exc}"
                    )
                    continue

            if predictions_for_model:
                model_month_values[model_name] = predictions_for_model

        out[city_label] = model_month_values

    return out


def draw_city_chart(
    city_label: str,
    model_forecasts: dict[str, list[float]],
    actual_map: dict[str, float],
    in_sample_model_preds: dict[str, dict[str, float]],
) -> Path:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    city_name, state_code = [item.strip() for item in city_label.split(",")]
    city_actuals = actual_map.get((city_name, state_code), {})
    in_sample_months = get_in_sample_months(city_actuals)
    all_months = in_sample_months + FORECAST_MONTHS

    if not all_months:
        raise ValueError(f"No data available for {city_label}")

    actual_values = [city_actuals.get(m) for m in in_sample_months]
    forecast_values = [v for values in model_forecasts.values() for v in values]
    in_sample_pred_values = [
        value
        for by_month in in_sample_model_preds.values()
        for value in by_month.values()
    ]
    value_pool = [v for v in actual_values if v is not None] + forecast_values + in_sample_pred_values

    min_y = min(value_pool) * 0.94
    max_y = max(value_pool) * 1.06
    if max_y <= min_y:
        max_y = min_y + 1.0

    width = 1400
    height = 820
    left = 90
    right = 40
    top = 90
    bottom = 120
    plot_w = width - left - right
    plot_h = height - top - bottom

    def x_pos(idx: int) -> float:
        if len(all_months) == 1:
            return left + plot_w / 2
        return left + (idx / (len(all_months) - 1)) * plot_w

    def y_pos(value: float) -> float:
        return top + (max_y - value) / (max_y - min_y) * plot_h

    parts: list[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">',
        '<rect width="100%" height="100%" fill="#ffffff"/>',
        svg_text(width / 2, 36, f"{city_label}: in-sample baseline + forecast paths", 24, weight="700"),
        svg_text(width / 2, 62, "Actuals + in-sample test predictions + future forecasts", 13),
        svg_line(left, top, left, top + plot_h, stroke="#111827", width=1.4),
        svg_line(left, top + plot_h, left + plot_w, top + plot_h, stroke="#111827", width=1.4),
    ]

    for value in axis_labels(min_y, max_y, 6):
        y = y_pos(value)
        parts.append(svg_line(left, y, left + plot_w, y, stroke="#e5e7eb", width=1.0))
        parts.append(svg_text(left - 10, y + 4, money(value), 11, anchor="end"))

    month_to_idx = {month: i for i, month in enumerate(all_months)}
    for month, idx in month_to_idx.items():
        x = x_pos(idx)
        is_forecast = month in FORECAST_MONTHS
        if is_forecast:
            parts.append(svg_line(x, top, x, top + plot_h, stroke="#fef3c7", width=1.0))
        label = month[2:]  # YY-MM
        # Only show every other label for in-sample months, show all forecast labels
        if idx % 2 == 0 or month in FORECAST_MONTHS:
            parts.append(svg_text(x, top + plot_h + 28, label, 10))

    if in_sample_months and FORECAST_MONTHS:
        split_x = x_pos(len(in_sample_months) - 0.5)
        parts.append(svg_line(split_x, top, split_x, top + plot_h, stroke="#9ca3af", width=1.2, dash="6 5"))
        parts.append(svg_text(split_x + 8, top + 18, "Forecast starts", 10, anchor="start"))

    actual_points: list[tuple[float, float]] = []
    for month in in_sample_months:
        value = city_actuals.get(month)
        if value is None:
            continue
        actual_points.append((x_pos(month_to_idx[month]), y_pos(value)))

    if len(actual_points) >= 2:
        path = " ".join(
            [f"M {actual_points[0][0]:.2f} {actual_points[0][1]:.2f}"]
            + [f"L {pt[0]:.2f} {pt[1]:.2f}" for pt in actual_points[1:]]
        )
        parts.append(f'<path d="{path}" fill="none" stroke="{MODEL_COLORS["Actual (in-sample)"]}" stroke-width="2.8"/>')
    for x, y in actual_points:
        parts.append(svg_circle(x, y, 4.2, MODEL_COLORS["Actual (in-sample)"]))

    last_actual_value = city_actuals.get(in_sample_months[-1]) if in_sample_months else None
    first_forecast_month = FORECAST_MONTHS[0]
    for model_name, values in model_forecasts.items():
        color = MODEL_COLORS.get(model_name, "#374151")

        in_sample_points = []
        by_month = in_sample_model_preds.get(model_name, {})
        for month in in_sample_months:
            if month not in by_month:
                continue
            in_sample_points.append((x_pos(month_to_idx[month]), y_pos(by_month[month])))

        if in_sample_points:
            # Connect from the actual data point at the FIRST in-sample month (index 0)
            first_in_sample_month = in_sample_months[0]
            first_actual_value = city_actuals.get(first_in_sample_month)
            
            if first_actual_value is not None:
                # Draw line from first actual data point to first prediction point
                parts.append(
                    svg_line(
                        x_pos(month_to_idx[first_in_sample_month]),
                        y_pos(first_actual_value),
                        in_sample_points[0][0],
                        in_sample_points[0][1],
                        stroke=color,
                        width=1.0,
                        dash="6 4"
                    )
                )
            
            # Draw the in-sample prediction line
            if len(in_sample_points) >= 2:
                test_path = " ".join(
                    [f"M {in_sample_points[0][0]:.2f} {in_sample_points[0][1]:.2f}"]
                    + [f"L {pt[0]:.2f} {pt[1]:.2f}" for pt in in_sample_points[1:]]
                )
                parts.append(
                    f'<path d="{test_path}" fill="none" stroke="{color}" stroke-width="1.8" stroke-dasharray="6 4"/>'
                )
            elif len(in_sample_points) == 1:
                # Single prediction point - show just the point
                pass
            
            for x, y in in_sample_points:
                parts.append(svg_circle(x, y, 2.6, color))

        f_points = []
        for idx, month in enumerate(FORECAST_MONTHS):
            value = values[idx]
            f_points.append((x_pos(month_to_idx[month]), y_pos(value)))

        # Connect from last in-sample prediction point to first forecast point
        if in_sample_points:
            last_pred_point = in_sample_points[-1]
            parts.append(
                svg_line(last_pred_point[0], last_pred_point[1], f_points[0][0], f_points[0][1], stroke=color, width=1.0, dash="4 4")
            )
        elif last_actual_value is not None:
            # Fallback: if no in-sample predictions exist, connect from actual data
            start_x = x_pos(month_to_idx[first_forecast_month])
            last_actual_x = x_pos(month_to_idx[in_sample_months[-1]])
            parts.append(
                svg_line(last_actual_x, y_pos(last_actual_value), start_x, y_pos(values[0]), stroke=color, width=1.0, dash="4 4")
            )

        path = " ".join(
            [f"M {f_points[0][0]:.2f} {f_points[0][1]:.2f}"]
            + [f"L {pt[0]:.2f} {pt[1]:.2f}" for pt in f_points[1:]]
        )
        parts.append(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="2.2"/>')
        for x, y in f_points:
            parts.append(svg_circle(x, y, 3.4, color))

    legend_items = ["Actual (in-sample)"] + list(model_forecasts.keys())
    legend_x = left + 8
    legend_y = 72
    for i, item in enumerate(legend_items):
        row = i // 4
        col = i % 4
        x = legend_x + col * 300
        y = legend_y + row * 22
        parts.append(svg_line(x, y, x + 20, y, stroke=MODEL_COLORS[item], width=2.6))
        parts.append(svg_text(x + 28, y + 4, item, 11, anchor="start"))

    parts.append(svg_text(width / 2, height - 20, "Solid lines: future forecast. Dashed lines: in-sample one-step test predictions.", 12))
    parts.append("</svg>")

    output_path = OUTPUT_DIR / f"city_forecast_path_{slugify_city(city_label)}.svg"
    output_path.write_text("\n".join(parts), encoding="utf-8")
    return output_path


def main() -> None:
    print(f"Reading in-sample monthly data from: {MONTHLY_DATA_PATH}")
    actual_map = load_city_actual_series()
    print("Loading modeling dataset for in-sample test predictions...")
    all_df = hpe.load_housing_data(MONTHLY_DATA_PATH)
    print("Computing rolling one-step in-sample test predictions...")
    in_sample_preds = build_in_sample_backtest_predictions(all_df)
    print(f"Writing city charts to: {OUTPUT_DIR}")

    outputs: list[Path] = []
    for city_label, model_forecasts in CITY_MODELS.items():
        outputs.append(draw_city_chart(city_label, model_forecasts, actual_map, in_sample_preds.get(city_label, {})))

    for output in outputs:
        print(f"- {output.relative_to(ROOT_DIR)}")


if __name__ == "__main__":
    main()