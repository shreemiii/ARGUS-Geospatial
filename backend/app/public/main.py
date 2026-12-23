"""Public ARGUS API: compare two dates for any place, with no account and no database.

It streams one JSON object per line, so the page can show real progress:

    {"type": "stage", "stage": "searching"}
    {"type": "result", "analysis": {...}, "images": {"before": "data:image/webp;base64,..."}}
    {"type": "error", "message": "..."}
"""

from __future__ import annotations

import base64
import io
import json
import logging
import queue
import tempfile
import threading
import time
from collections import deque
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.processing.change_detection import ChangeDetectionError
from app.processing.sentinel2 import RasterAssetError, RasterPreparationError
from app.public.area_analysis import AreaAnalysisError, PreparedScene, analyze_area, prepare_scene, square_around
from app.public.scenes import rank_scenes
from app.satellite.base import SatelliteProvider, SatelliteProviderError
from app.satellite.planetary_computer import PlanetaryComputerProvider

logger = logging.getLogger(__name__)

ARCHIVE_START = date(2017, 4, 1)
MAXIMUM_WINDOW_DAYS = 186
THRESHOLD = 0.40
SCENE_ATTEMPTS = 2
ACCEPTABLE_CLOUD = 0.05
MAXIMUM_CONCURRENT = 3
REQUESTS_PER_WINDOW = 12
RATE_WINDOW_SECONDS = 600
HEARTBEAT_SECONDS = 5

EmitStage = Callable[[str], None]


class DateWindow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start: date
    end: date

    @model_validator(mode="after")
    def check_order(self) -> DateWindow:
        if self.end < self.start:
            raise ValueError("The end date must be after the start date.")
        if self.start < ARCHIVE_START:
            raise ValueError("Imagery is available from April 2017.")
        if (self.end - self.start) > timedelta(days=MAXIMUM_WINDOW_DAYS):
            raise ValueError("Choose a window of six months or less.")
        return self


class AnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    longitude: float = Field(ge=-179.9, le=179.9)
    latitude: float = Field(ge=-70, le=75)
    size_km: float = Field(default=5, ge=2, le=8)
    before: DateWindow
    after: DateWindow

    @model_validator(mode="after")
    def check_windows(self) -> AnalyzeRequest:
        if self.after.start <= self.before.end:
            raise ValueError("The second window must start after the first one ends.")
        return self


class RateLimiter:
    """Sliding window per client. Kept in memory: each server instance counts on its own."""

    def __init__(self, limit: int, window_seconds: float) -> None:
        self._limit = limit
        self._window = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        with self._lock:
            for client in [name for name, hits in self._hits.items() if now - hits[-1] > self._window]:
                del self._hits[client]
            hits = self._hits.setdefault(key, deque())
            while hits and now - hits[0] > self._window:
                hits.popleft()
            if len(hits) >= self._limit:
                return False
            hits.append(now)
            return True


router = APIRouter(tags=["public"])
limiter = RateLimiter(REQUESTS_PER_WINDOW, RATE_WINDOW_SECONDS)
slots = threading.BoundedSemaphore(MAXIMUM_CONCURRENT)


def _data_url(image: Image.Image) -> str:
    buffer = io.BytesIO()
    image.save(buffer, format="WEBP", quality=80, method=4)
    return "data:image/webp;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def _clearest_scene(
    observations: list[dict[str, Any]], *, geometry: dict[str, Any], directory: Path, label: str
) -> PreparedScene:
    best: PreparedScene | None = None
    for attempt, observation in enumerate(observations[:SCENE_ATTEMPTS]):
        try:
            scene = prepare_scene(geometry=geometry, observation=observation, directory=directory / f"{label}{attempt}")
        except (RasterAssetError, RasterPreparationError):
            logger.warning("Scene %s could not be prepared", observation["item_id"], exc_info=True)
            continue
        if best is None or scene.result.cloud_fraction < best.result.cloud_fraction:
            best = scene
        if best.result.cloud_fraction <= ACCEPTABLE_CLOUD:
            break
    if best is None:
        raise AreaAnalysisError("The satellite archive did not return usable images for this place. Try other dates.")
    if best.result.valid_fraction < 0.25:
        raise AreaAnalysisError(f"Clouds cover most of this place in the {label} window. Try a longer or different window.")
    return best


def run_analysis(request: AnalyzeRequest, provider: SatelliteProvider, emit: EmitStage) -> dict[str, Any]:
    geometry = square_around(request.longitude, request.latitude, request.size_km)

    emit("searching")
    before_found = rank_scenes(provider, geometry=geometry, start=request.before.start, end=request.before.end)
    if not before_found:
        raise AreaAnalysisError("No clear satellite image of this place in the first window. Try a longer window.")
    tile = before_found[0]["metadata"].get("s2:mgrs_tile")
    after_found = rank_scenes(
        provider, geometry=geometry, start=request.after.start, end=request.after.end, preferred_tile=tile
    )
    if not after_found:
        raise AreaAnalysisError("No clear satellite image of this place in the second window. Try a longer window.")

    with tempfile.TemporaryDirectory(prefix="argus-") as temporary:
        directory = Path(temporary)
        emit("downloading")
        with ThreadPoolExecutor(max_workers=2) as executor:
            before_job = executor.submit(
                _clearest_scene, before_found, geometry=geometry, directory=directory, label="first"
            )
            after_job = executor.submit(
                _clearest_scene, after_found, geometry=geometry, directory=directory, label="second"
            )
            before, after = before_job.result(), after_job.result()

        analysis, layers = analyze_area(
            geometry=geometry,
            before=before,
            after=after,
            directory=directory / "result",
            threshold=THRESHOLD,
            minimum_change_area_m2=10_000,
            maximum_events=80,
            on_progress=emit,
        )
        return {
            "type": "result",
            "analysis": {**analysis, "scenes_considered": {"before": len(before_found), "after": len(after_found)}},
            "images": {name: _data_url(image) for name, image in layers.items()},
        }


def _stream(request: AnalyzeRequest, provider: SatelliteProvider) -> Iterator[str]:
    messages: queue.Queue[dict[str, Any]] = queue.Queue()

    def work() -> None:
        try:
            messages.put(run_analysis(request, provider, lambda stage: messages.put({"type": "stage", "stage": stage})))
        except (AreaAnalysisError, ChangeDetectionError) as exc:
            detail = str(exc) if isinstance(exc, AreaAnalysisError) else "The two images have too few clear pixels in common."
            messages.put({"type": "error", "message": detail})
        except SatelliteProviderError:
            logger.exception("Satellite catalog unavailable")
            messages.put({"type": "error", "message": "The satellite catalog is not responding. Try again in a minute."})
        except Exception:
            logger.exception("Public analysis failed")
            messages.put({"type": "error", "message": "The analysis failed. Try again, or pick another place."})
        finally:
            slots.release()

    threading.Thread(target=work, daemon=True).start()
    while True:
        try:
            message = messages.get(timeout=HEARTBEAT_SECONDS)
        except queue.Empty:
            message = {"type": "waiting"}
        yield json.dumps(message, separators=(",", ":")) + "\n"
        if message["type"] in {"result", "error"}:
            return


@router.get("/public/health")
def health() -> dict[str, str]:
    return {"name": "ARGUS public API", "status": "healthy"}


@router.post("/public/analyze")
def analyze(body: AnalyzeRequest, request: Request) -> StreamingResponse:
    forwarded = request.headers.get("x-forwarded-for", "")
    client = forwarded.split(",")[0].strip() or (request.client.host if request.client else "unknown")
    if not limiter.allow(client):
        raise HTTPException(status_code=429, detail="You have run many analyses. Please wait a few minutes.")
    if body.after.end > date.today() + timedelta(days=1):
        raise HTTPException(status_code=422, detail="The second window ends in the future.")
    if not slots.acquire(blocking=False):
        raise HTTPException(status_code=503, detail="ARGUS is busy with other analyses. Try again in a moment.")
    return StreamingResponse(
        _stream(body, PlanetaryComputerProvider()),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


app = FastAPI(title="ARGUS public API", description=__doc__)
# Open to every site on purpose: there are no accounts, cookies or private data behind it.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
app.include_router(router)
app.add_api_route("/", health, methods=["GET"])
