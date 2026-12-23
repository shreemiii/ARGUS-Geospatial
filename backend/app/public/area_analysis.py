"""Run the ARGUS pipeline for one area and two scenes, without a database.

The same steps back the monitor workflow: preprocessing, change scoring, vectorization and
semantic interpretation. This module chains them for a single request and renders the results as
images, so the public site can show real output with no account.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import rasterio
from PIL import Image
from pyproj import CRS
from rasterio.warp import transform as transform_points
from shapely.geometry import shape

from app.processing.change_detection import run_change_detection
from app.processing.sentinel2 import NODATA_VALUE, PreparedRasterResult, prepare_sentinel2_raster
from app.processing.vectorization import EVENT_GENERATION_VERSION, EventCandidate, build_event_candidates
from app.semantic.inference import infer_semantic_change
from app.semantic.raster import ComparisonRasters, event_evidence, load_comparison_rasters

METERS_PER_DEGREE = 111_320.0
DISPLAY_FILENAME = "display.tif"
# Band order written by the preprocessing step.
B02, B03, B04, B08, B11, B12 = range(6)

ProgressCallback = Callable[[str], None]


class AreaAnalysisError(Exception):
    """The analysis could not be completed. The message is safe to show to a visitor."""


@dataclass(slots=True)
class PreparedScene:
    observation: dict[str, Any]
    result: PreparedRasterResult
    directory: Path


def square_around(longitude: float, latitude: float, size_km: float) -> dict[str, Any]:
    """A square polygon, in degrees, centred on a point."""
    half_height = size_km * 500.0 / METERS_PER_DEGREE
    half_width = half_height / max(0.05, math.cos(math.radians(latitude)))
    west, east = longitude - half_width, longitude + half_width
    south, north = latitude - half_height, latitude + half_height
    return {
        "type": "Polygon",
        "coordinates": [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
    }


def prepare_scene(*, geometry: dict[str, Any], observation: dict[str, Any], directory: Path) -> PreparedScene:
    result = prepare_sentinel2_raster(
        monitor_geometry_wgs84=geometry,
        provider=observation["provider"],
        collection=observation["collection"],
        item_id=observation["item_id"],
        assets=observation["assets"],
        target_directory=directory,
        observation_metadata=observation["metadata"],
        display_filename=DISPLAY_FILENAME,
    )
    return PreparedScene(observation=observation, result=result, directory=directory)


def _read_display(scene: PreparedScene) -> np.ndarray:
    with rasterio.open(scene.directory / DISPLAY_FILENAME) as dataset:
        stack = dataset.read()
    return np.where(np.isclose(stack, NODATA_VALUE), np.nan, stack)


def _index(numerator: np.ndarray, denominator: np.ndarray) -> np.ndarray:
    total = numerator + denominator
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where(np.abs(total) > 1e-6, (numerator - denominator) / total, np.nan)


def shared_exposure(*stacks: np.ndarray) -> float:
    """One brightness for every date of an area, so unchanged ground looks the same in all of them."""
    visible = np.concatenate([stack[[B02, B03, B04]].ravel()[::7] for stack in stacks])
    visible = visible[np.isfinite(visible)]
    if not visible.size:
        return 1.0
    return float(np.clip(np.percentile(visible, 97) / 0.30, 0.55, 2.0))


def _composite(
    stack: np.ndarray,
    bands: tuple[int, int, int],
    ceilings: tuple[float, float, float],
    exposure: float,
) -> Image.Image:
    channels = []
    for band, ceiling in zip(bands, ceilings, strict=True):
        scaled = np.clip(np.nan_to_num(stack[band]) / (ceiling * exposure), 0.0, 1.0)
        channels.append((np.power(scaled, 0.72) * 255).astype(np.uint8))
    alpha = np.where(np.isfinite(stack[list(bands)]).all(axis=0), 255, 0).astype(np.uint8)
    return Image.fromarray(np.dstack([*channels, alpha]), mode="RGBA")


def render_true_color(stack: np.ndarray, exposure: float = 1.0) -> Image.Image:
    return _composite(stack, (B04, B03, B02), (0.30, 0.30, 0.30), exposure)


def render_infrared(stack: np.ndarray, exposure: float = 1.0) -> Image.Image:
    return _composite(stack, (B08, B04, B03), (0.50, 0.30, 0.30), exposure)


def render_shortwave(stack: np.ndarray, exposure: float = 1.0) -> Image.Image | None:
    if stack.shape[0] <= B12:
        return None
    return _composite(stack, (B12, B08, B04), (0.45, 0.50, 0.30), exposure)


HEAT_STOPS = np.array(
    [[0.0, 24, 52, 110, 0], [0.3, 52, 120, 196, 90], [0.55, 128, 190, 226, 165], [0.78, 236, 200, 108, 215], [1.0, 255, 240, 190, 245]]
)


def render_change_heat(score: np.ndarray) -> Image.Image:
    valid = np.isfinite(score) & ~np.isclose(score, NODATA_VALUE)
    values = np.where(valid, score, 0.0)
    channels = [np.interp(values, HEAT_STOPS[:, 0], HEAT_STOPS[:, column]) for column in range(1, 5)]
    channels[3] = np.where(valid, channels[3], 0)
    return Image.fromarray(np.dstack(channels).astype(np.uint8), mode="RGBA")


def raster_corners(path: Path) -> list[list[float]]:
    """Corners in longitude/latitude: top left, top right, bottom right, bottom left."""
    with rasterio.open(path) as dataset:
        bounds = dataset.bounds
        longitudes, latitudes = transform_points(
            dataset.crs,
            "EPSG:4326",
            [bounds.left, bounds.right, bounds.right, bounds.left],
            [bounds.top, bounds.top, bounds.bottom, bounds.bottom],
        )
    return [[round(x, 6), round(y, 6)] for x, y in zip(longitudes, latitudes, strict=True)]


def scene_index_means(scene: PreparedScene, stack: np.ndarray | None = None) -> dict[str, float | None]:
    """Area means of the vegetation, water and built-up indices over cloud-free pixels."""
    stack = _read_display(scene) if stack is None else stack
    with rasterio.open(scene.result.valid_mask_path) as dataset:
        valid = dataset.read(1) == 1

    def mean(values: np.ndarray) -> float | None:
        selected = values[valid & np.isfinite(values)]
        return round(float(selected.mean()), 4) if selected.size else None

    water = _index(stack[B03], stack[B08])
    water_selected = water[valid & np.isfinite(water)]
    return {
        "ndvi": mean(_index(stack[B08], stack[B04])),
        "ndwi": mean(water),
        "ndbi": mean(_index(stack[B11], stack[B08])) if stack.shape[0] > B11 else None,
        "water_fraction": round(float((water_selected > 0.1).mean()), 4) if water_selected.size else None,
    }


def describe_observation(scene: PreparedScene) -> dict[str, Any]:
    observation = scene.observation
    return {
        "item_id": observation["item_id"],
        "acquired_at": observation["acquired_at"].isoformat(),
        "platform": observation["platform"],
        "processing_baseline": observation["metadata"].get("s2:processing_baseline"),
        "scene_cloud_cover": observation["cloud_cover"],
        "area_cloud_fraction": round(scene.result.cloud_fraction, 4),
        "valid_fraction": round(scene.result.valid_fraction, 4),
    }


def _read_optional(path: Path) -> tuple[np.ndarray, float | None]:
    with rasterio.open(path) as dataset:
        return dataset.read(1), dataset.nodata


def _event_payload(index: int, candidate: EventCandidate, rasters: ComparisonRasters) -> dict[str, Any]:
    evidence = event_evidence(rasters, candidate.geometry_wgs84)
    outcome = infer_semantic_change(spectral=evidence, embedding_distance=None, baseline_land_cover=None)
    centroid = shape(candidate.geometry_wgs84).representative_point()

    def rounded(value: float | None) -> float | None:
        return None if value is None else round(value, 4)

    return {
        "id": f"e{index}",
        "geometry": candidate.geometry_wgs84,
        "point": [round(centroid.x, 6), round(centroid.y, 6)],
        "area_m2": round(candidate.area_m2, 1),
        "mean_change_score": round(candidate.mean_change_score, 4),
        "max_change_score": round(candidate.max_change_score, 4),
        "confidence": round(candidate.confidence, 4),
        "severity": candidate.severity,
        "label": outcome.semantic_label,
        "label_confidence": round(outcome.semantic_confidence, 4),
        "pattern": outcome.diagnostics["surface_pattern"],
        "signals": {name: value for name, value in outcome.signal_scores.items() if value > 0},
        "indices": {
            "ndvi": [rounded(evidence.before_ndvi_mean), rounded(evidence.after_ndvi_mean)],
            "ndwi": [rounded(evidence.before_ndwi_mean), rounded(evidence.after_ndwi_mean)],
            "ndbi": [rounded(evidence.before_built_up_score), rounded(evidence.after_built_up_score)],
            "nbr": [rounded(evidence.before_nbr_mean), rounded(evidence.after_nbr_mean)],
        },
    }


def analyze_area(
    *,
    geometry: dict[str, Any],
    before: PreparedScene,
    after: PreparedScene,
    directory: Path,
    threshold: float,
    minimum_change_area_m2: float,
    maximum_events: int = 60,
    on_progress: ProgressCallback = lambda _stage: None,
) -> tuple[dict[str, Any], dict[str, Image.Image]]:
    """Compare two prepared scenes. Returns the JSON payload and the rendered layers."""
    on_progress("comparing")
    detection = run_change_detection(
        monitor_geometry_wgs84=geometry,
        before_multispectral_path=before.result.storage_path,
        before_valid_mask_path=before.result.valid_mask_path,
        after_multispectral_path=after.result.storage_path,
        after_valid_mask_path=after.result.valid_mask_path,
        threshold=threshold,
        minimum_change_area_m2=minimum_change_area_m2,
        target_directory=directory,
    )

    score, score_nodata = _read_optional(detection.change_score_path)
    mask, _ = _read_optional(detection.change_mask_path)
    valid, _ = _read_optional(detection.valid_comparison_mask_path)
    delta_ndvi, ndvi_nodata = _read_optional(detection.abs_delta_ndvi_path)
    distance, distance_nodata = _read_optional(detection.spectral_distance_path)

    on_progress("outlining")
    vectors = build_event_candidates(
        change_mask_array=mask,
        change_score_array=score,
        valid_comparison_mask=valid,
        abs_delta_ndvi_array=delta_ndvi,
        spectral_distance_array=distance,
        score_nodata=float(score_nodata if score_nodata is not None else NODATA_VALUE),
        ndvi_nodata=ndvi_nodata,
        spectral_nodata=distance_nodata,
        transform=detection.comparison_grid.transform,
        crs=CRS.from_user_input(detection.comparison_grid.crs),
        analysis_valid_pixel_count=detection.valid_pixel_count,
        generation_version=EVENT_GENERATION_VERSION,
    )
    candidates = sorted(vectors.candidates, key=lambda item: item.area_m2, reverse=True)
    # Vectorization can leave slivers behind after simplification.
    candidates = [item for item in candidates if item.area_m2 >= minimum_change_area_m2 * 0.5]

    on_progress("interpreting")
    rasters = load_comparison_rasters(
        before_multispectral_path=before.result.storage_path,
        before_valid_mask_path=before.result.valid_mask_path,
        after_multispectral_path=after.result.storage_path,
        after_valid_mask_path=after.result.valid_mask_path,
        analysis_valid_comparison_mask_path=detection.valid_comparison_mask_path,
        before_band_names=before.result.band_names,
        after_band_names=after.result.band_names,
    )
    events = [
        _event_payload(index, candidate, rasters)
        for index, candidate in enumerate(candidates[:maximum_events], start=1)
    ]

    on_progress("rendering")
    before_stack, after_stack = _read_display(before), _read_display(after)
    exposure = shared_exposure(before_stack, after_stack)
    layers: dict[str, Image.Image] = {
        "before": render_true_color(before_stack, exposure),
        "after": render_true_color(after_stack, exposure),
        "before-infrared": render_infrared(before_stack, exposure),
        "after-infrared": render_infrared(after_stack, exposure),
        "change": render_change_heat(score),
    }
    for name, stack in (("before-shortwave", before_stack), ("after-shortwave", after_stack)):
        image = render_shortwave(stack, exposure)
        if image is not None:
            layers[name] = image

    histogram, _ = np.histogram(score[valid == 1], bins=24, range=(0.0, 1.0))
    payload = {
        "area": geometry,
        "exposure": round(exposure, 4),
        "corners": {
            "before": raster_corners(before.result.storage_path),
            "after": raster_corners(after.result.storage_path),
            "change": raster_corners(detection.change_score_path),
        },
        "before": {**describe_observation(before), "indices": scene_index_means(before, before_stack)},
        "after": {**describe_observation(after), "indices": scene_index_means(after, after_stack)},
        "summary": {
            "changed_area_m2": round(detection.changed_area_m2, 1),
            "changed_fraction": round(detection.changed_fraction, 5),
            "compared_area_m2": round(detection.valid_pixel_count * vectors.pixel_area_m2, 1),
            "mean_change_score": round(detection.mean_change_score, 4),
            "event_count": len(candidates),
            "events_returned": len(events),
            "threshold": threshold,
            "minimum_change_area_m2": minimum_change_area_m2,
            "score_histogram": [int(value) for value in histogram],
        },
        "events": events,
    }
    return payload, layers
