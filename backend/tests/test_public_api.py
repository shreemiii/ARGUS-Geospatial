from __future__ import annotations

import json
from datetime import date, datetime, timezone
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.main import app as full_app
from app.public import main as public
from app.public.area_analysis import AreaAnalysisError, square_around
from app.public.scenes import rank_scenes
from app.satellite.base import SatelliteProviderError

BODY = {
    "longitude": -121.61,
    "latitude": 39.76,
    "size_km": 5,
    "before": {"start": "2018-09-01", "end": "2018-10-31"},
    "after": {"start": "2019-09-01", "end": "2019-10-31"},
}


@pytest.fixture(autouse=True)
def fresh_limits(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(public, "limiter", public.RateLimiter(3, 60))
    monkeypatch.setattr(public, "PlanetaryComputerProvider", lambda: None)


@pytest.fixture()
def api() -> TestClient:
    return TestClient(public.app)


def lines(response: Any) -> list[dict[str, Any]]:
    return [json.loads(line) for line in response.text.splitlines()]


def test_streams_progress_then_the_result(api: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def fake(request: public.AnalyzeRequest, provider: object, emit: public.EmitStage) -> dict[str, Any]:
        emit("searching")
        emit("comparing")
        return {"type": "result", "analysis": {"size": request.size_km}, "images": {}}

    monkeypatch.setattr(public, "run_analysis", fake)
    response = api.post("/public/analyze", json=BODY)
    assert [item["type"] for item in lines(response)] == ["stage", "stage", "result"]
    assert lines(response)[-1]["analysis"] == {"size": 5}


@pytest.mark.parametrize(
    ("raised", "shown"),
    [
        (AreaAnalysisError("Too cloudy."), "Too cloudy."),
        (SatelliteProviderError("https://internal/secret"), "The satellite catalog is not responding. Try again in a minute."),
        (RuntimeError("/private/path"), "The analysis failed. Try again, or pick another place."),
    ],
)
def test_errors_are_explained_without_internals(
    api: TestClient, monkeypatch: pytest.MonkeyPatch, raised: Exception, shown: str
) -> None:
    def fail(*_args: object) -> dict[str, Any]:
        raise raised

    monkeypatch.setattr(public, "run_analysis", fail)
    assert lines(api.post("/public/analyze", json=BODY)) == [{"type": "error", "message": shown}]
    # The slot is free again, so later visitors are not locked out.
    assert public.slots.acquire(blocking=False)
    public.slots.release()


@pytest.mark.parametrize(
    "change",
    [
        {"size_km": 50},
        {"latitude": 89},
        {"before": {"start": "2015-01-01", "end": "2015-02-01"}},
        {"before": {"start": "2018-01-01", "end": "2019-01-01"}},
        {"after": {"start": "2018-10-01", "end": "2018-10-31"}},
        {"after": {"start": "2090-01-01", "end": "2090-02-01"}},
        {"extra": 1},
    ],
)
def test_rejects_bad_requests(api: TestClient, change: dict[str, Any]) -> None:
    assert api.post("/public/analyze", json={**BODY, **change}).status_code == 422


def test_limits_each_visitor_separately(api: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(public, "run_analysis", lambda *_: {"type": "result", "analysis": {}, "images": {}})
    codes = [api.post("/public/analyze", json=BODY, headers={"x-forwarded-for": "10.0.0.1"}).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    assert api.post("/public/analyze", json=BODY, headers={"x-forwarded-for": "10.0.0.2"}).status_code == 200


def test_the_full_app_serves_it_without_an_account() -> None:
    assert TestClient(full_app).get("/public/health").json()["status"] == "healthy"


def test_the_area_is_square_on_the_ground() -> None:
    ring = square_around(20.0, 60.0, 5)["coordinates"][0]
    width, height = ring[1][0] - ring[0][0], ring[2][1] - ring[1][1]
    # A degree of longitude is half as long at 60 degrees north.
    assert width == pytest.approx(2 * height, rel=0.01)


def test_prefers_clear_scenes_that_cover_the_whole_area() -> None:
    area = square_around(10.0, 45.0, 5)

    def item(name: str, cloud: float, tile: str, footprint: dict[str, Any], day: int = 1) -> dict[str, Any]:
        return {
            "item_id": name,
            "cloud_cover": cloud,
            "geometry": footprint,
            "metadata": {"s2:mgrs_tile": tile},
            "acquired_at": datetime(2024, 6, day, tzinfo=timezone.utc),
        }

    whole, part = square_around(10.0, 45.0, 100), square_around(10.03, 45.0, 5)

    class Provider:
        def search_sentinel2_observations(self, **_: object) -> object:
            return type(
                "Found",
                (),
                {
                    "observations": [
                        item("cloudy", 30, "A", whole, 1),
                        item("clear-other-tile", 1, "B", whole, 2),
                        item("clear-but-partial", 0, "A", part, 3),
                        item("clear", 5, "A", whole, 4),
                        item("clear-again", 5, "A", whole, 4),
                    ]
                },
            )()

    window = {"geometry": area, "start": date(2024, 6, 1), "end": date(2024, 6, 30)}
    assert [scene["item_id"] for scene in rank_scenes(Provider(), **window)] == ["clear-other-tile", "clear", "cloudy"]
    assert rank_scenes(Provider(), **window, preferred_tile="A")[0]["item_id"] == "clear"
