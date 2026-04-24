#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import multiprocessing as mp
import queue
import sys
import threading
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pandas as pd

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT = SCRIPT_DIR if (SCRIPT_DIR / "index.html").exists() else SCRIPT_DIR.parent
DATA_DIR = ROOT / "data"
DEFAULT_PORT = 8765
PREDICTIONS_CSV = DATA_DIR / "redfine_monthly_predictions.csv"

if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))


@dataclass
class PredictionJob:
    job_id: str
    city: str
    state_code: str
    property_type: str
    model_names: list[str]
    horizon_months: int
    process: mp.Process
    result_queue: mp.Queue
    status: str = "queued"
    started_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    completed_models: list[str] = field(default_factory=list)
    current_model_name: str = ""
    result: dict | None = None
    error: str | None = None


class JobRegistry:
    def __init__(self) -> None:
        self._jobs: dict[str, PredictionJob] = {}
        self._lock = threading.Lock()

    def create_or_get_active_job(
        self,
        city: str,
        state_code: str,
        property_type: str,
        model_names: list[str],
        horizon_months: int,
    ) -> tuple[PredictionJob, bool]:
        with self._lock:
            active_job = self._active_job_locked()
            if active_job:
                return active_job, False

            job_id = uuid.uuid4().hex
            q: mp.Queue = mp.Queue()
            process = mp.Process(
                target=_prediction_worker,
                kwargs={
                    "result_queue": q,
                    "output_path": str(PREDICTIONS_CSV),
                    "city": city,
                    "state_code": state_code,
                    "property_type": property_type,
                    "model_names": model_names,
                    "horizon_months": horizon_months,
                },
                daemon=True,
            )
            job = PredictionJob(
                job_id=job_id,
                city=city,
                state_code=state_code,
                property_type=property_type,
                model_names=list(model_names),
                horizon_months=horizon_months,
                process=process,
                result_queue=q,
                status="running",
                current_model_name=model_names[0] if model_names else "",
            )
            self._jobs[job_id] = job
            process.start()
            return job, True

    def get_job(self, job_id: str) -> PredictionJob | None:
        with self._lock:
            job = self._jobs.get(job_id)
        if job:
            self._refresh_job(job)
        return job

    def cancel_job(self, job_id: str) -> PredictionJob | None:
        job = self.get_job(job_id)
        if not job:
            return None
        if job.process.is_alive():
            job.process.terminate()
            job.process.join(timeout=2)
        job.status = "canceled"
        job.error = None
        return job

    def get_active_job(self) -> PredictionJob | None:
        with self._lock:
            return self._active_job_locked()

    def _active_job_locked(self) -> PredictionJob | None:
        for job in self._jobs.values():
            self._refresh_job(job)
            if job.status in {"queued", "running"}:
                return job
        return None

    def _refresh_job(self, job: PredictionJob) -> None:
        try:
            while True:
                message = job.result_queue.get_nowait()
                status = message.get("status")
                if status == "progress":
                    current_model_name = str(message.get("current_model_name", "")).strip()
                    if current_model_name:
                        job.current_model_name = current_model_name
                    completed = message.get("completed_models")
                    if isinstance(completed, list):
                        job.completed_models = [str(model).strip() for model in completed if str(model).strip()]
                if status == "completed":
                    job.status = "completed"
                    job.result = message.get("result")
                    job.error = None
                elif status == "failed":
                    job.status = "failed"
                    job.error = message.get("error") or "Prediction failed."
        except queue.Empty:
            pass

        if job.status in {"queued", "running"} and not job.process.is_alive():
            job.process.join(timeout=0.1)
            if job.result is None and job.error is None:
                job.status = "failed"
                job.error = "Prediction process ended unexpectedly."


JOBS = JobRegistry()


def _prediction_worker(
    *,
    result_queue: mp.Queue,
    output_path: str,
    city: str,
    state_code: str,
    property_type: str,
    model_names: list[str],
    horizon_months: int,
) -> None:
    try:
        from housing_pricing_estimator import generate_city_predictions, normalize_model_name

        completed_models: list[str] = []
        normalized_models = [normalize_model_name(model_name) for model_name in model_names]
        predictions: list[dict[str, object]] = []
        metadata: list[dict[str, object]] = []
        saved_to = output_path

        for model_name in normalized_models:
            result_queue.put(
                {
                    "status": "progress",
                    "current_model_name": model_name,
                    "completed_models": completed_models,
                }
            )
            result = generate_city_predictions(
                input_path=None,
                output_path=output_path,
                city=city,
                state_code=state_code,
                property_type=property_type or None,
                horizon_months=horizon_months,
                model_name=model_name,
            )
            saved_to = str(result.get("saved_to", saved_to))
            predictions.append(result.get("prediction", {}))
            metadata.append(result.get("metadata", {}))
            completed_models.append(model_name)

        result = {
            "saved_to": saved_to,
            "prediction_count": len(predictions),
            "model_count": len(normalized_models),
            "predictions": predictions,
            "metadata": metadata,
        }
        result_queue.put({"status": "completed", "result": result})
    except Exception as exc:  # noqa: BLE001
        result_queue.put({"status": "failed", "error": str(exc)})


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format: str, *args) -> None:  # noqa: A003
        if not getattr(self, "path", "").startswith(("/favicon", "/.well-known")):
            super().log_message(format, *args)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/api/predictions/list":
            self._handle_list_predictions()
            return
        if parsed.path == "/api/predictions/job":
            self._handle_prediction_job(parsed)
            return
        if parsed.path == "/api/predictions/active":
            self._handle_active_prediction()
            return
        if parsed.path == "/api/predictions/models":
            self._handle_prediction_models()
            return
        if parsed.path == "/api/predictions/city":
            self._handle_city_predictions(parsed)
            return
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/api/predictions/generate":
            self._handle_generate_prediction()
            return
        if parsed.path == "/api/predictions/cancel":
            self._handle_cancel_prediction()
            return
        self.send_error(HTTPStatus.NOT_FOUND, "Unknown API endpoint")

    def do_DELETE(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/api/predictions":
            self._handle_delete_prediction(parsed)
            return
        self.send_error(HTTPStatus.NOT_FOUND, "Unknown API endpoint")

    def _handle_list_predictions(self) -> None:
        rows = _prediction_rows()
        self._send_json(HTTPStatus.OK, {"rows": rows, "path": str(PREDICTIONS_CSV)})

    def _handle_city_predictions(self, parsed) -> None:
        query = parse_qs(parsed.query)
        city = _required_query_value(query, "city")
        state_code = _required_query_value(query, "state_code")
        property_type = _single_query_value(query, "property_type")
        if not city or not state_code:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "city and state_code are required."})
            return

        rows = [
            row for row in _prediction_rows()
            if str(row.get("city", "")).strip().casefold() == city.casefold()
            and str(row.get("state_code", "")).strip().upper() == state_code.upper()
            and (property_type is None or str(row.get("property_type", "")).strip() == property_type)
        ]
        rows.sort(key=lambda row: str(row.get("prediction_date", "")))
        self._send_json(HTTPStatus.OK, {"rows": rows})

    def _handle_prediction_job(self, parsed) -> None:
        query = parse_qs(parsed.query)
        job_id = _required_query_value(query, "id")
        if not job_id:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Job id is required."})
            return
        job = JOBS.get_job(job_id)
        if not job:
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Prediction job not found."})
            return
        self._send_json(HTTPStatus.OK, _serialize_job(job))

    def _handle_active_prediction(self) -> None:
        job = JOBS.get_active_job()
        self._send_json(HTTPStatus.OK, {"job": _serialize_job(job) if job else None})

    def _handle_prediction_models(self) -> None:
        from housing_pricing_estimator import DEFAULT_MODEL_NAME, list_model_options

        self._send_json(
            HTTPStatus.OK,
            {
                "default_model": DEFAULT_MODEL_NAME,
                "models": list_model_options(include_unavailable=False),
            },
        )

    def _handle_generate_prediction(self) -> None:
        payload = self._read_json_body()
        city = str(payload.get("city", "")).strip()
        state_code = str(payload.get("state_code", "")).strip().upper()
        property_type = str(payload.get("property_type", "Unknown")).strip() or "Unknown"
        incoming_model_names = payload.get("model_names")
        if isinstance(incoming_model_names, list):
            raw_model_names = [str(model_name).strip() for model_name in incoming_model_names if str(model_name).strip()]
        else:
            model_name = str(payload.get("model_name", "dlinear")).strip() or "dlinear"
            raw_model_names = [model_name]
        horizon_months = int(payload.get("horizon_months", 1) or 1)
        if not city or not state_code:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "city and state_code are required."})
            return
        if horizon_months < 1:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "horizon_months must be at least 1."})
            return
        if not raw_model_names:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "At least one model_name is required."})
            return

        try:
            from housing_pricing_estimator import normalize_model_name

            seen: set[str] = set()
            model_names = []
            for model_name in raw_model_names:
                normalized = normalize_model_name(model_name)
                if normalized in seen:
                    continue
                seen.add(normalized)
                model_names.append(normalized)
        except Exception as exc:  # noqa: BLE001
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        job, created = JOBS.create_or_get_active_job(
            city=city,
            state_code=state_code,
            property_type=property_type,
            model_names=model_names,
            horizon_months=horizon_months,
        )
        self._send_json(HTTPStatus.ACCEPTED if created else HTTPStatus.OK, _serialize_job(job))

    def _handle_cancel_prediction(self) -> None:
        payload = self._read_json_body()
        job_id = str(payload.get("id", "")).strip()
        if not job_id:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Job id is required."})
            return
        job = JOBS.cancel_job(job_id)
        if not job:
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Prediction job not found."})
            return
        self._send_json(HTTPStatus.OK, _serialize_job(job))

    def _handle_delete_prediction(self, parsed) -> None:
        query = parse_qs(parsed.query)
        city = _required_query_value(query, "city")
        state_code = _required_query_value(query, "state_code")
        property_type = _single_query_value(query, "property_type")
        model_names = query.get("model_name") or query.get("model_names")
        if not city or not state_code:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "city and state_code are required."})
            return
        removed = delete_predictions_local(
            PREDICTIONS_CSV,
            city=city,
            state_code=state_code,
            property_type=property_type,
            model_names=model_names,
        )
        self._send_json(HTTPStatus.OK, {"removed": removed})

    def _read_json_body(self) -> dict:
        content_length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(content_length) if content_length > 0 else b"{}"
        if not raw:
            return {}
        try:
            return json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON body: {exc}") from exc

    def _send_json(self, status: HTTPStatus, payload: dict) -> None:
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)


# Helpers -------------------------------------------------------------------------
def _serialize_job(job: PredictionJob) -> dict:
    return {
        "job_id": job.job_id,
        "city": job.city,
        "state_code": job.state_code,
        "property_type": job.property_type,
        "model_name": job.current_model_name or (job.model_names[0] if job.model_names else ""),
        "model_names": job.model_names,
        "completed_models": job.completed_models,
        "horizon_months": job.horizon_months,
        "status": job.status,
        "started_at": job.started_at,
        "result": job.result,
        "error": job.error,
    }



def _prediction_rows() -> list[dict]:
    df = read_prediction_csv_local(PREDICTIONS_CSV)
    if df.empty:
        return []
    for column in df.columns:
        if pd.api.types.is_bool_dtype(df[column]):
            df[column] = df[column].astype(bool)
    rows = df.fillna("").to_dict(orient="records")
    return rows



def _single_query_value(query: dict[str, list[str]], key: str) -> str | None:
    values = query.get(key)
    if not values:
        return None
    value = values[0].strip()
    return value or None



def _required_query_value(query: dict[str, list[str]], key: str) -> str:
    return _single_query_value(query, key) or ""



def read_prediction_csv_local(output_path: str | Path) -> pd.DataFrame:
    output = Path(output_path)
    if not output.exists() or output.stat().st_size == 0:
        return pd.DataFrame(
            columns=[
                "city", "state_code", "property_type", "prediction_date", "predicted_median_sale_price",
                "model_name", "is_prediction", "source_last_period", "generated_at",
            ]
        )

    df = pd.read_csv(output)
    df.columns = [str(col).strip().lower() for col in df.columns]
    return df



def write_prediction_csv_local(df: pd.DataFrame, output_path: str | Path) -> Path:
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



def delete_predictions_local(
    output_path: str | Path,
    city: str,
    state_code: str,
    property_type: str | None = None,
    model_names: list[str] | None = None,
) -> int:
    existing = read_prediction_csv_local(output_path)
    if existing.empty:
        return 0

    city_key = city.strip().casefold()
    state_key = state_code.strip().upper()
    mask = (
        existing["city"].astype(str).str.strip().str.casefold() == city_key
    ) & (
        existing["state_code"].astype(str).str.strip().str.upper() == state_key
    )
    if property_type:
        mask &= existing["property_type"].astype(str).str.strip() == property_type.strip()
    if model_names:
        mask &= existing["model_name"].astype(str).str.strip().str.lower().isin(
            [str(model_name).strip().lower() for model_name in model_names if str(model_name).strip()]
        )

    removed = int(mask.sum())
    if removed:
        write_prediction_csv_local(existing.loc[~mask].copy(), output_path)
    return removed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"TCP port (default {DEFAULT_PORT})")
    parser.add_argument("--bind", default="127.0.0.1", help="Bind address (default 127.0.0.1)")
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    httpd = ThreadingHTTPServer((args.bind, args.port), Handler)
    url = f"http://{args.bind}:{args.port}/index.html"
    print(f"Serving {ROOT}")
    print(f"Open: {url}")
    print("Ctrl+C to stop")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
