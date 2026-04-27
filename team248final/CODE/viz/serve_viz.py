#!/usr/bin/env python3
from __future__ import annotations

import argparse
import errno
import json
import os
import time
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
MONTHLY_DATA_CSV = DATA_DIR / "redfin_monthly_data.csv"
CITY_REFERENCE_CSV = DATA_DIR / "us-cities-top-1k.csv"


class ReuseAddrThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


REDFIN_STATUS_CACHE_TTL_SECONDS = 30 * 60
REDFIN_STATUS_CACHE: dict[str, object] = {"checked_at": 0.0, "latest_period": "", "error": "", "rows_scanned": 0}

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
    target_months: list[str]
    process: mp.Process
    result_queue: mp.Queue
    model_target_months: dict[str, list[str]] = field(default_factory=dict)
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

    def create_or_get_active_job(self, city: str, state_code: str, property_type: str, model_names: list[str], horizon_months: int, target_months: list[str] | None = None, model_target_months: dict[str, list[str]] | None = None) -> tuple[PredictionJob, bool]:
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
                    "target_months": target_months or [],
                    "model_target_months": model_target_months or {},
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
                target_months=target_months or [],
                model_target_months=model_target_months or {},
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
                elif status == "completed":
                    job.status = "completed"
                    job.result = message.get("result")
                    job.error = None
                    completed = message.get("completed_models")
                    if isinstance(completed, list):
                        job.completed_models = [str(model).strip() for model in completed if str(model).strip()]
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


@dataclass
class RedfinFetchJob:
    job_id: str
    process: mp.Process
    result_queue: mp.Queue
    status: str = "queued"
    started_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    result: dict | None = None
    progress: dict | None = None
    error: str | None = None


class RedfinFetchRegistry:
    def __init__(self) -> None:
        self._jobs: dict[str, RedfinFetchJob] = {}
        self._lock = threading.Lock()

    def create_or_get_active_job(self) -> tuple[RedfinFetchJob, bool]:
        with self._lock:
            active = self._active_job_locked()
            if active:
                return active, False

            job_id = uuid.uuid4().hex
            q: mp.Queue = mp.Queue()
            process = mp.Process(
                target=_redfin_fetch_worker,
                kwargs={
                    "result_queue": q,
                    "data_path": str(MONTHLY_DATA_CSV),
                    "city_reference_file": str(CITY_REFERENCE_CSV),
                },
                daemon=True,
            )
            job = RedfinFetchJob(job_id=job_id, process=process, result_queue=q, status="running")
            self._jobs[job_id] = job
            process.start()
            return job, True

    def get_job(self, job_id: str) -> RedfinFetchJob | None:
        with self._lock:
            job = self._jobs.get(job_id)
        if job:
            self._refresh_job(job)
        return job

    def get_active_job(self) -> RedfinFetchJob | None:
        with self._lock:
            return self._active_job_locked()

    def cancel_job(self, job_id: str) -> RedfinFetchJob | None:
        job = self.get_job(job_id)
        if not job:
            return None
        if job.process.is_alive():
            job.process.terminate()
            job.process.join(timeout=2)
        job.status = "canceled"
        job.error = None
        return job

    def _active_job_locked(self) -> RedfinFetchJob | None:
        for job in self._jobs.values():
            self._refresh_job(job)
            if job.status in {"queued", "running"}:
                return job
        return None

    def _refresh_job(self, job: RedfinFetchJob) -> None:
        try:
            while True:
                message = job.result_queue.get_nowait()
                status = message.get("status")
                if status == "completed":
                    job.status = "completed"
                    job.result = message.get("result")
                    job.error = None
                elif status == "progress":
                    job.progress = message.get("progress") or {}
                elif status == "failed":
                    job.status = "failed"
                    job.error = message.get("error") or "Redfin data fetch failed."
        except queue.Empty:
            pass

        if job.status in {"queued", "running"} and not job.process.is_alive():
            job.process.join(timeout=0.1)
            if job.result is None and job.error is None:
                job.status = "failed"
                job.error = "Redfin data fetch process ended unexpectedly."


REDFIN_FETCH_JOBS = RedfinFetchRegistry()


def _redfin_fetch_worker(*, result_queue: mp.Queue, data_path: str, city_reference_file: str) -> None:
    try:
        from fetch_monthly_redfin_data import fetch_monthly_redfin_data

        data = Path(data_path)
        data.parent.mkdir(parents=True, exist_ok=True)
        temp_path = data.with_suffix(".pending.csv")
        if temp_path.exists():
            temp_path.unlink()

        def progress_callback(progress: dict[str, object]) -> None:
            result_queue.put({"status": "progress", "progress": progress})

        previous_latest = latest_period_from_csv(data)
        result = fetch_monthly_redfin_data(
            output_file=temp_path,
            city_reference_file=city_reference_file,
            progress_callback=progress_callback,
            incremental_after=previous_latest or None,
        )

        temp_latest = latest_period_from_csv(temp_path) or str(result.get("latest_period", ""))
        new_latest = merge_incremental_redfin_csv(existing_path=data, new_rows_path=temp_path)
        result["previous_latest_period"] = previous_latest
        result["latest_period"] = new_latest or previous_latest or temp_latest
        result["newer_data_found"] = bool(temp_latest and (not previous_latest or temp_latest > previous_latest))
        result["incremental_start_period"] = result.get("start_date", "")
        result_queue.put({"status": "completed", "result": result})
    except Exception as exc:  # noqa: BLE001
        result_queue.put({"status": "failed", "error": str(exc)})


def _prediction_worker(
    *,
    result_queue: mp.Queue,
    output_path: str,
    city: str,
    state_code: str,
    property_type: str,
    model_names: list[str],
    horizon_months: int,
    target_months: list[str] | None = None,
    model_target_months: dict[str, list[str]] | None = None,
) -> None:
    try:
        from housing_pricing_estimator import DEFAULT_MODEL_NAME, generate_city_predictions, normalize_model_name

        normalized_models: list[str] = []
        seen: set[str] = set()
        for raw_model_name in model_names or [DEFAULT_MODEL_NAME]:
            model_name = normalize_model_name(raw_model_name)
            if model_name in seen:
                continue
            seen.add(model_name)
            normalized_models.append(model_name)
        if not normalized_models:
            normalized_models = [normalize_model_name(DEFAULT_MODEL_NAME)]

        months_by_model: dict[str, list[str]] = {}
        if isinstance(model_target_months, dict) and model_target_months:
            for raw_model_name, raw_months in model_target_months.items():
                model_name = normalize_model_name(str(raw_model_name))
                months = normalize_month_list(raw_months)
                if months:
                    months_by_model[model_name] = months
            normalized_models = [model for model in normalized_models if model in months_by_model]
        else:
            months = normalize_month_list(target_months or [])
            months_by_model = {model_name: months for model_name in normalized_models if months}

        if not normalized_models or not any(months_by_model.values()):
            raise ValueError("No new prediction months remain for the selected model(s).")

        conflicts: list[dict[str, str]] = []
        for model_name, months in months_by_model.items():
            conflicts.extend(existing_prediction_conflicts_local(
                output_path,
                city=city,
                state_code=state_code,
                property_type=property_type,
                prediction_dates=months,
                model_names=[model_name],
            ))
        if conflicts:
            raise ValueError(format_prediction_conflict_error(conflicts))

        completed_models: list[str] = []
        all_predictions: list[dict[str, object]] = []
        metadata: list[dict[str, object]] = []
        saved_to = output_path

        for model_name in normalized_models:
            model_months = months_by_model.get(model_name, [])
            if not model_months:
                continue
            result_queue.put({
                "status": "progress",
                "current_model_name": model_name,
                "completed_models": completed_models,
            })
            result = generate_city_predictions(
                input_path=None,
                output_path=output_path,
                city=city,
                state_code=state_code,
                property_type=property_type or None,
                horizon_months=horizon_months,
                model_name=model_name,
                target_months=model_months,
            )
            saved_to = str(result.get("saved_to", saved_to))
            generated_predictions = result.get("predictions")
            if isinstance(generated_predictions, list):
                all_predictions.extend(generated_predictions)
            elif result.get("prediction"):
                all_predictions.append(result.get("prediction", {}))
            metadata.append(result.get("metadata", {}))
            completed_models.append(model_name)

        result_queue.put({
            "status": "completed",
            "completed_models": completed_models,
            "result": {
                "saved_to": saved_to,
                "prediction_count": len(all_predictions),
                "model_count": len(normalized_models),
                "predictions": all_predictions,
                "metadata": metadata,
            },
        })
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
        if parsed.path == "/api/redfin/status":
            self._handle_redfin_status()
            return
        if parsed.path == "/api/redfin/fetch/active":
            self._handle_active_redfin_fetch()
            return
        if parsed.path == "/api/redfin/fetch/job":
            self._handle_redfin_fetch_job(parsed)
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
        if parsed.path == "/api/redfin/fetch/start":
            self._handle_start_redfin_fetch()
            return
        if parsed.path == "/api/redfin/fetch/cancel":
            self._handle_cancel_redfin_fetch()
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
        if REDFIN_FETCH_JOBS.get_active_job():
            self._send_json(HTTPStatus.CONFLICT, {"error": "Redfin data is currently being refreshed. Predictions are disabled until the refresh finishes."})
            return

        payload = self._read_json_body()
        city = str(payload.get("city", "")).strip()
        state_code = str(payload.get("state_code", "")).strip().upper()
        property_type = str(payload.get("property_type", "Unknown")).strip() or "Unknown"
        from housing_pricing_estimator import DEFAULT_MODEL_NAME
        raw_prediction_requests = payload.get("prediction_requests")
        prediction_requests: list[dict[str, object]] = []
        if isinstance(raw_prediction_requests, list):
            for item in raw_prediction_requests:
                if not isinstance(item, dict):
                    continue
                raw_model = str(item.get("model_name") or item.get("model") or "").strip()
                raw_months = item.get("target_months") or item.get("prediction_months") or []
                months = normalize_month_list(raw_months)
                if raw_model and months:
                    prediction_requests.append({"model_name": raw_model, "target_months": months})

        incoming_model_names = payload.get("model_names")
        if prediction_requests:
            raw_model_names = [str(request["model_name"]).strip() for request in prediction_requests]
            target_months = normalize_month_list([month for request in prediction_requests for month in request["target_months"]])
        elif isinstance(incoming_model_names, list):
            raw_model_names = [str(model_name).strip() for model_name in incoming_model_names if str(model_name).strip()]
            target_months = normalize_month_list(payload.get("target_months") or payload.get("prediction_months") or [])
        else:
            model_name = str(payload.get("model_name", DEFAULT_MODEL_NAME)).strip() or DEFAULT_MODEL_NAME
            raw_model_names = [model_name]
            target_months = normalize_month_list(payload.get("target_months") or payload.get("prediction_months") or [])

        try:
            horizon_months = int(payload.get("horizon_months", 1) or 1)
        except (TypeError, ValueError):
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "horizon_months must be a whole number from 1 to 12."})
            return

        if not city or not state_code:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "city and state_code are required."})
            return
        if not raw_model_names:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Select at least one prediction model."})
            return
        if not target_months:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Select at least one forecast month."})
            return
        if len(target_months) > 12:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Select no more than 12 forecast months."})
            return

        latest_period = latest_period_from_csv(MONTHLY_DATA_CSV)
        allowed_months = prediction_month_options_from_latest(latest_period, count=12)
        invalid_months = [month for month in target_months if month not in allowed_months]
        if invalid_months:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Prediction months must be in the next 12 months after the latest Redfin month.", "invalid_months": invalid_months})
            return

        if target_months:
            horizon_months = max(month_distance(latest_period, month) for month in target_months)
        if horizon_months < 1 or horizon_months > 12:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "horizon_months must be between 1 and 12."})
            return

        try:
            from housing_pricing_estimator import normalize_model_name

            seen: set[str] = set()
            model_names: list[str] = []
            model_target_months: dict[str, list[str]] = {}
            if len(raw_model_names) > 20:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Select no more than 20 prediction models."})
                return
            if prediction_requests:
                for request in prediction_requests:
                    normalized = normalize_model_name(str(request["model_name"]))
                    months = normalize_month_list(request.get("target_months", []))
                    if not months:
                        continue
                    if normalized not in seen:
                        seen.add(normalized)
                        model_names.append(normalized)
                    model_target_months.setdefault(normalized, [])
                    model_target_months[normalized] = sorted(set(model_target_months[normalized]) | set(months))
            else:
                for raw_model_name in raw_model_names:
                    normalized = normalize_model_name(raw_model_name)
                    if normalized in seen:
                        continue
                    seen.add(normalized)
                    model_names.append(normalized)
                model_target_months = {model_name: target_months for model_name in model_names}
        except Exception as exc:  # noqa: BLE001
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        conflicts: list[dict[str, str]] = []
        for model_name, months in model_target_months.items():
            conflicts.extend(existing_prediction_conflicts_local(
                PREDICTIONS_CSV,
                city=city,
                state_code=state_code,
                property_type=property_type,
                prediction_dates=months,
                model_names=[model_name],
            ))
        if conflicts:
            self._send_json(
                HTTPStatus.CONFLICT,
                {
                    "error": format_prediction_conflict_error(conflicts),
                    "conflicts": conflicts,
                },
            )
            return

        job, created = JOBS.create_or_get_active_job(
            city=city,
            state_code=state_code,
            property_type=property_type,
            model_names=model_names,
            horizon_months=horizon_months,
            target_months=target_months,
            model_target_months=model_target_months,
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
        prediction_date = _single_query_value(query, "prediction_date")
        model_names = query.get("model_name") or query.get("model_names") or []
        if not city or not state_code:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "city and state_code are required."})
            return
        removed = delete_predictions_local(
            PREDICTIONS_CSV,
            city=city,
            state_code=state_code,
            property_type=property_type,
            prediction_date=prediction_date,
            model_names=model_names,
        )
        self._send_json(HTTPStatus.OK, {"removed": removed})

    def _handle_redfin_status(self) -> None:
        active = REDFIN_FETCH_JOBS.get_active_job()
        local_latest = latest_period_from_csv(MONTHLY_DATA_CSV)
        remote_status = redfin_latest_period_cached(force=False, allow_stale=bool(active))
        redfin_latest = str(remote_status.get("latest_period", ""))
        check_error = str(remote_status.get("error", ""))
        has_newer = bool(redfin_latest and (not local_latest or redfin_latest > local_latest))
        self._send_json(
            HTTPStatus.OK,
            {
                "data_path": str(MONTHLY_DATA_CSV),
                "city_reference_file": str(CITY_REFERENCE_CSV),
                "latest_period": local_latest,
                "local_latest_period": local_latest,
                "redfin_latest_period": redfin_latest,
                "has_newer_data": has_newer,
                "up_to_date": bool(redfin_latest and local_latest and redfin_latest <= local_latest),
                "check_error": check_error,
                "checked_at": remote_status.get("checked_at", ""),
                "rows_scanned": remote_status.get("rows_scanned", 0),
                "prediction_month_options": prediction_month_options_from_latest(local_latest, count=12),
                "active_job": _serialize_redfin_fetch_job(active) if active else None,
            },
        )

    def _handle_active_redfin_fetch(self) -> None:
        job = REDFIN_FETCH_JOBS.get_active_job()
        self._send_json(HTTPStatus.OK, {"job": _serialize_redfin_fetch_job(job) if job else None})

    def _handle_redfin_fetch_job(self, parsed) -> None:
        query = parse_qs(parsed.query)
        job_id = _required_query_value(query, "id")
        if not job_id:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Job id is required."})
            return
        job = REDFIN_FETCH_JOBS.get_job(job_id)
        if not job:
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Redfin fetch job not found."})
            return
        self._send_json(HTTPStatus.OK, _serialize_redfin_fetch_job(job))

    def _handle_start_redfin_fetch(self) -> None:
        if JOBS.get_active_job():
            self._send_json(HTTPStatus.CONFLICT, {"error": "A prediction is currently running. Cancel or finish it before refreshing Redfin data."})
            return
        job, created = REDFIN_FETCH_JOBS.create_or_get_active_job()
        self._send_json(HTTPStatus.ACCEPTED if created else HTTPStatus.OK, _serialize_redfin_fetch_job(job))

    def _handle_cancel_redfin_fetch(self) -> None:
        payload = self._read_json_body()
        job_id = str(payload.get("id", "")).strip()
        if not job_id:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Job id is required."})
            return
        job = REDFIN_FETCH_JOBS.cancel_job(job_id)
        if not job:
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Redfin fetch job not found."})
            return
        self._send_json(HTTPStatus.OK, _serialize_redfin_fetch_job(job))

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
        "target_months": job.target_months,
        "model_target_months": job.model_target_months,
        "status": job.status,
        "started_at": job.started_at,
        "result": job.result,
        "error": job.error,
    }


def _serialize_redfin_fetch_job(job: RedfinFetchJob | None) -> dict | None:
    if not job:
        return None
    return {
        "job_id": job.job_id,
        "status": job.status,
        "started_at": job.started_at,
        "progress": job.progress or {},
        "result": job.result,
        "error": job.error,
    }


def month_key(value: object) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    if not text:
        return ""
    parsed = pd.to_datetime(text, errors="coerce")
    if pd.isna(parsed):
        return ""
    return pd.Timestamp(parsed).to_period("M").to_timestamp().strftime("%Y-%m-%d")


def add_months(month: str, offset: int) -> str:
    if not month:
        return ""
    return (pd.Timestamp(month).to_period("M").to_timestamp() + pd.DateOffset(months=offset)).strftime("%Y-%m-%d")


def month_distance(start_month: str, target_month: str) -> int:
    start = pd.Timestamp(start_month).to_period("M")
    target = pd.Timestamp(target_month).to_period("M")
    return int((target - start).n)


def normalize_month_list(values: object) -> list[str]:
    if isinstance(values, str):
        raw_values = [part.strip() for part in values.split(",")]
    elif isinstance(values, list):
        raw_values = values
    else:
        raw_values = []
    return sorted({key for key in (month_key(value) for value in raw_values) if key})


def latest_period_from_csv(path: str | Path) -> str:
    csv_path = Path(path)
    if not csv_path.exists() or csv_path.stat().st_size == 0:
        return ""
    try:
        periods = pd.read_csv(csv_path, usecols=["period_begin"], dtype=str)
    except Exception:  # noqa: BLE001
        return ""
    parsed = pd.to_datetime(periods["period_begin"], errors="coerce")
    if parsed.notna().any():
        return parsed.max().to_period("M").to_timestamp().strftime("%Y-%m-%d")
    return ""


def merge_incremental_redfin_csv(existing_path: str | Path, new_rows_path: str | Path) -> str:
    """Merge newly fetched Redfin rows into the existing CSV without losing old data."""
    existing = Path(existing_path)
    new_rows = Path(new_rows_path)

    frames: list[pd.DataFrame] = []
    if existing.exists() and existing.stat().st_size > 0:
        try:
            frames.append(pd.read_csv(existing, dtype=str, low_memory=False))
        except pd.errors.EmptyDataError:
            pass

    if new_rows.exists() and new_rows.stat().st_size > 0:
        try:
            incremental = pd.read_csv(new_rows, dtype=str, low_memory=False)
            if not incremental.empty:
                frames.append(incremental)
        except pd.errors.EmptyDataError:
            pass

    if not frames:
        return ""

    merged = pd.concat(frames, ignore_index=True)
    merged.columns = [str(col).strip().lower() for col in merged.columns]

    dedupe_cols = [
        col for col in ["period_begin", "period_end", "city", "state_code", "property_type", "region_type", "table_id"]
        if col in merged.columns
    ]
    if dedupe_cols:
        merged = merged.drop_duplicates(subset=dedupe_cols, keep="last")

    sort_cols = [col for col in ["state_code", "city", "region", "period_begin"] if col in merged.columns]
    if sort_cols:
        merged = merged.sort_values(sort_cols, kind="stable").reset_index(drop=True)

    existing.parent.mkdir(parents=True, exist_ok=True)
    pending_output = existing.with_suffix(".merge.csv")
    merged.to_csv(pending_output, index=False)
    os.replace(pending_output, existing)

    if new_rows.exists():
        try:
            new_rows.unlink()
        except OSError:
            pass

    return latest_period_from_csv(existing)


def prediction_month_options_from_latest(latest_period: str, count: int = 12) -> list[str]:
    if not latest_period:
        return []
    return [add_months(latest_period, offset) for offset in range(1, count + 1)]


def redfin_latest_period_cached(*, force: bool = False, allow_stale: bool = False) -> dict[str, object]:
    now = time.time()
    checked_at = float(REDFIN_STATUS_CACHE.get("checked_at") or 0.0)
    has_cached = bool(REDFIN_STATUS_CACHE.get("latest_period") or REDFIN_STATUS_CACHE.get("error"))
    cache_fresh = has_cached and (now - checked_at) < REDFIN_STATUS_CACHE_TTL_SECONDS

    if allow_stale and has_cached:
        return dict(REDFIN_STATUS_CACHE)
    if cache_fresh and not force:
        return dict(REDFIN_STATUS_CACHE)

    try:
        from fetch_monthly_redfin_data import check_latest_available_period

        result = check_latest_available_period()
        REDFIN_STATUS_CACHE.update({
            "checked_at": now,
            "latest_period": str(result.get("latest_period", "")),
            "error": "",
            "rows_scanned": int(result.get("rows_scanned") or 0),
            "source_url": str(result.get("source_url", "")),
        })
    except Exception as exc:  # noqa: BLE001
        REDFIN_STATUS_CACHE.update({
            "checked_at": now,
            "latest_period": str(REDFIN_STATUS_CACHE.get("latest_period", "")),
            "error": str(exc),
            "rows_scanned": int(REDFIN_STATUS_CACHE.get("rows_scanned") or 0),
        })
    return dict(REDFIN_STATUS_CACHE)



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



def _prediction_match_mask(existing: pd.DataFrame, city: str, state_code: str, property_type: str | None = None) -> pd.Series:
    city_key = city.strip().casefold()
    state_key = state_code.strip().upper()
    mask = (
        existing["city"].astype(str).str.strip().str.casefold() == city_key
    ) & (
        existing["state_code"].astype(str).str.strip().str.upper() == state_key
    )
    if property_type:
        mask &= existing["property_type"].astype(str).str.strip() == property_type.strip()
    return mask


def existing_prediction_conflicts_local(
    output_path: str | Path,
    city: str,
    state_code: str,
    property_type: str | None = None,
    prediction_dates: list[str] | None = None,
    model_names: list[str] | None = None,
) -> list[dict[str, str]]:
    existing = read_prediction_csv_local(output_path)
    if existing.empty:
        return []

    mask = _prediction_match_mask(existing, city=city, state_code=state_code, property_type=property_type)
    wanted_months = set(normalize_month_list(prediction_dates or []))
    if wanted_months:
        mask &= existing["prediction_date"].map(month_key).isin(wanted_months)

    normalized_models = {str(model).strip().lower().replace("-", "_").replace(" ", "_") for model in (model_names or []) if str(model).strip()}
    if normalized_models and "model_name" in existing.columns:
        mask &= existing["model_name"].astype(str).str.strip().str.lower().str.replace("-", "_", regex=False).str.replace(" ", "_", regex=False).isin(normalized_models)

    conflicts: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for _, row in existing.loc[mask].iterrows():
        period = month_key(row.get("prediction_date", ""))
        model_name = str(row.get("model_name", "")).strip().lower().replace("-", "_").replace(" ", "_")
        if not period or not model_name:
            continue
        key = (period, model_name)
        if key in seen:
            continue
        seen.add(key)
        conflicts.append({"prediction_date": period, "model_name": model_name})

    conflicts.sort(key=lambda item: (item["prediction_date"], item["model_name"]))
    return conflicts


def format_prediction_conflict_error(conflicts: list[dict[str, str]]) -> str:
    if not conflicts:
        return "A prediction already exists for the requested model and month."
    shown = [f"{item['model_name']} for {item['prediction_date']}" for item in conflicts[:5]]
    extra = f" and {len(conflicts) - len(shown)} more" if len(conflicts) > len(shown) else ""
    return "Prediction already exists for " + ", ".join(shown) + extra + ". Delete the existing prediction before generating it again."


def existing_prediction_months_local(output_path: str | Path, city: str, state_code: str, property_type: str | None = None, prediction_dates: list[str] | None = None, model_names: list[str] | None = None) -> list[str]:
    conflicts = existing_prediction_conflicts_local(
        output_path,
        city=city,
        state_code=state_code,
        property_type=property_type,
        prediction_dates=prediction_dates,
        model_names=model_names,
    )
    return sorted({item["prediction_date"] for item in conflicts})


def city_prediction_exists_local(output_path: str | Path, city: str, state_code: str, property_type: str | None = None) -> bool:
    return bool(existing_prediction_months_local(output_path, city=city, state_code=state_code, property_type=property_type))


def read_prediction_csv_local(output_path: str | Path) -> pd.DataFrame:
    output = Path(output_path)
    if not output.exists() or output.stat().st_size == 0:
        return pd.DataFrame(
            columns=[
                "city", "state_code", "property_type", "prediction_date", "predicted_median_sale_price",
                "predicted_median_sale_price_yoy", "model_name", "is_prediction", "source_last_period", "generated_at",
            ]
        )

    df = pd.read_csv(output)
    df.columns = [str(col).strip().lower() for col in df.columns]
    required_cols = [
        "city", "state_code", "property_type", "prediction_date", "predicted_median_sale_price",
        "predicted_median_sale_price_yoy", "model_name", "is_prediction", "source_last_period", "generated_at",
    ]
    for col in required_cols:
        if col not in df.columns:
            df[col] = ""
    return df



def write_prediction_csv_local(df: pd.DataFrame, output_path: str | Path) -> Path:
    output = Path(output_path).expanduser().resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    ordered_cols = [
        "city", "state_code", "property_type", "prediction_date", "predicted_median_sale_price",
        "predicted_median_sale_price_yoy", "model_name", "is_prediction", "source_last_period", "generated_at",
    ]
    writable = df.copy()
    for col in ordered_cols:
        if col not in writable.columns:
            writable[col] = ""
    writable = writable[ordered_cols].sort_values(["state_code", "city", "property_type", "prediction_date"]).reset_index(drop=True)
    writable.to_csv(output, index=False)
    return output



def delete_predictions_local(output_path: str | Path, city: str, state_code: str, property_type: str | None = None, prediction_date: str | None = None, model_names: list[str] | None = None) -> int:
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
    if prediction_date:
        mask &= existing["prediction_date"].map(month_key) == month_key(prediction_date)
    if model_names and "model_name" in existing.columns:
        normalized_models = {str(model).strip().lower() for model in model_names if str(model).strip()}
        if normalized_models:
            mask &= existing["model_name"].astype(str).str.strip().str.lower().isin(normalized_models)

    removed = int(mask.sum())
    if removed:
        write_prediction_csv_local(existing.loc[~mask].copy(), output_path)
    return removed


def _browser_base_url(srv_host: str, port: int) -> str:
    if srv_host in ("0.0.0.0", ""):
        return f"http://127.0.0.1:{port}"
    if ":" in srv_host:
        return f"http://[{srv_host}]:{port}"
    return f"http://{srv_host}:{port}"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help=f"TCP port, or 0 to let the OS choose a free port (default {DEFAULT_PORT})",
    )
    parser.add_argument("--bind", default="127.0.0.1", help="Bind address (default 127.0.0.1)")
    args = parser.parse_args()
    if args.port < 0:
        print("--port must be >= 0 (use 0 for a free port)", file=sys.stderr)
        raise SystemExit(2)

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        httpd = ReuseAddrThreadingHTTPServer((args.bind, args.port), Handler)
    except OSError as e:
        in_use = e.errno == errno.EADDRINUSE or (sys.platform == "win32" and getattr(e, "winerror", None) == 10048)
        if in_use:
            if args.port == 0:
                print(
                    f"Could not get a free port on {args.bind!r} (all ephemeral ports in use, or listen denied). "
                    f"List listeners: `lsof -nP -iTCP -sTCP:LISTEN`",
                    file=sys.stderr,
                )
            else:
                print(
                    f"Could not listen on {args.bind!r}:{args.port} (address already in use). "
                    f"Try `python {Path(__file__).name} --port 0` to auto-pick a port, or "
                    f"`lsof -i :{args.port}`. Many servers? `lsof -nP -iTCP -sTCP:LISTEN`",
                    file=sys.stderr,
                )
            raise SystemExit(1) from e
        raise
    _host, bound_port = httpd.server_address[:2]
    base = _browser_base_url(_host, bound_port)
    url = f"{base}/index.html"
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
