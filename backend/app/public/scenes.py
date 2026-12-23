"""Pick the clearest Sentinel-2 scene for an area and a date window."""

from __future__ import annotations

from collections import OrderedDict
from datetime import date, datetime, time, timezone
from typing import Any

from shapely.geometry import shape

from app.satellite.base import SatelliteProvider

SEARCH_LIMIT = 60
# Tile borders overlap by about 10 km, so an area is almost always inside one whole tile.
MINIMUM_COVERAGE = 0.995


def _coverage(geometry: dict[str, Any], observation: dict[str, Any]) -> float:
    area = shape(geometry)
    return area.intersection(shape(observation["geometry"])).area / area.area


def _tile(observation: dict[str, Any]) -> str | None:
    return observation["metadata"].get("s2:mgrs_tile")


def rank_scenes(
    provider: SatelliteProvider,
    *,
    geometry: dict[str, Any],
    start: date,
    end: date,
    max_cloud_cover: float = 60.0,
    preferred_tile: str | None = None,
) -> list[dict[str, Any]]:
    """Scenes that cover the whole area, clearest first, one per acquisition."""
    found = provider.search_sentinel2_observations(
        intersects_geometry=geometry,
        start_datetime=datetime.combine(start, time.min, tzinfo=timezone.utc),
        end_datetime=datetime.combine(end, time.max, tzinfo=timezone.utc),
        max_cloud_cover=max_cloud_cover,
        limit=SEARCH_LIMIT,
    )
    covering = [item for item in found.observations if _coverage(geometry, item) >= MINIMUM_COVERAGE]
    covering.sort(key=lambda item: (_tile(item) != preferred_tile if preferred_tile else False, item["cloud_cover"] or 0.0))

    # The archive can hold the same acquisition twice, processed at different times.
    unique: OrderedDict[tuple[Any, ...], dict[str, Any]] = OrderedDict()
    for item in covering:
        unique.setdefault((item["acquired_at"], _tile(item)), item)
    return list(unique.values())
