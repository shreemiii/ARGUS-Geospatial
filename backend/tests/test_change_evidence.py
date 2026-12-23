"""Behaviour that keeps the detector honest: water, quiet scenes, calibration and labels."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import transform_geom

from app.processing import run_change_detection
from app.processing.change_detection import ChangeDetectionResult
from app.processing.sentinel2 import apply_reflectance_scaling, resolve_reflectance_scaling
from app.semantic.inference import infer_semantic_change
from app.semantic.raster import EventSpectralEvidence

SIZE = 80
CRS = "EPSG:32617"
ORIGIN = (500_000.0, 3_900_000.0)
# Reflectance in B02, B03, B04, B08.
FOREST = (0.03, 0.05, 0.03, 0.32)
SOIL = (0.12, 0.16, 0.20, 0.26)
WATER = (0.05, 0.04, 0.02, 0.01)


def scene(*patches: tuple[tuple[slice, slice], tuple[float, ...]], base: tuple[float, ...], noise: float = 0.0, seed: int = 0) -> np.ndarray:
    stack = np.stack([np.full((SIZE, SIZE), value, dtype=np.float32) for value in base])
    for (rows, cols), values in patches:
        for band, value in enumerate(values):
            stack[band, rows, cols] = value
    if noise:
        stack += np.random.default_rng(seed).normal(0, noise, stack.shape).astype(np.float32)
    return np.maximum(stack, 0)


def compare(directory: Path, before: np.ndarray, after: np.ndarray, threshold: float = 0.4) -> ChangeDetectionResult:
    transform = from_origin(*ORIGIN, 10, 10)
    paths = {}
    for name, stack in {"before": before, "after": after}.items():
        paths[name], paths[f"{name}_mask"] = directory / f"{name}.tif", directory / f"{name}_mask.tif"
        profile = {"driver": "GTiff", "width": SIZE, "height": SIZE, "crs": CRS, "transform": transform}
        with rasterio.open(paths[name], "w", count=len(stack), dtype="float32", nodata=-9999.0, **profile) as output:
            output.write(stack)
        with rasterio.open(paths[f"{name}_mask"], "w", count=1, dtype="uint8", **profile) as output:
            output.write(np.ones((1, SIZE, SIZE), dtype=np.uint8))
    x, y = ORIGIN
    edge = SIZE * 10
    ring = [[x, y - edge], [x + edge, y - edge], [x + edge, y], [x, y], [x, y - edge]]
    return run_change_detection(
        monitor_geometry_wgs84=transform_geom(CRS, "EPSG:4326", {"type": "Polygon", "coordinates": [ring]}),
        before_multispectral_path=paths["before"],
        before_valid_mask_path=paths["before_mask"],
        after_multispectral_path=paths["after"],
        after_valid_mask_path=paths["after_mask"],
        threshold=threshold,
        minimum_change_area_m2=1000,
        target_directory=directory / "result",
    )


def test_cleared_forest_is_found_at_its_real_size(tmp_path: Path) -> None:
    patch = (slice(20, 40), slice(20, 40))
    result = compare(tmp_path, scene(base=FOREST, noise=0.004), scene((patch, SOIL), base=FOREST, noise=0.004, seed=1))
    assert result.changed_area_m2 == pytest.approx(20 * 20 * 100, rel=0.05)


def test_a_scene_with_only_noise_reports_nothing(tmp_path: Path) -> None:
    result = compare(tmp_path, scene(base=FOREST, noise=0.004), scene(base=FOREST, noise=0.004, seed=1))
    assert result.changed_area_m2 == 0


def test_glint_on_open_water_is_not_a_change(tmp_path: Path) -> None:
    sea = (slice(None), slice(0, 40))
    glint = (0.17, 0.15, 0.12, 0.10)
    result = compare(tmp_path, scene((sea, WATER), base=FOREST), scene((sea, glint), base=FOREST))
    assert result.changed_area_m2 == 0


def test_water_that_dries_up_is_a_change(tmp_path: Path) -> None:
    lake = (slice(30, 60), slice(30, 60))
    result = compare(tmp_path, scene((lake, WATER), base=FOREST), scene((lake, SOIL), base=FOREST))
    assert result.changed_area_m2 == pytest.approx(30 * 30 * 100, rel=0.05)


@pytest.mark.parametrize(("baseline", "offset"), [("03.00", 0.0), ("04.00", -0.1), ("05.10", -0.1), (None, 0.0), ("unknown", 0.0)])
def test_offset_follows_the_processing_baseline(baseline: str | None, offset: float) -> None:
    scaling = resolve_reflectance_scaling(
        provider="planetary_computer",
        collection="sentinel-2-l2a",
        asset_key="B04",
        asset_payload={},
        dataset_scale=None,
        dataset_offset=None,
        observation_metadata={"s2:processing_baseline": baseline},
    )
    assert scaling.offset == pytest.approx(offset)


def test_the_same_ground_reads_the_same_before_and_after_the_format_change() -> None:
    valid = np.ones((1, 2), dtype=bool)
    old = apply_reflectance_scaling(np.array([[300.0, 0.0]]), scale=0.0001, offset=0.0, valid_mask=valid)
    new = apply_reflectance_scaling(np.array([[1300.0, 980.0]]), scale=0.0001, offset=-0.1, valid_mask=valid)
    # The second pixel falls just below zero after the correction and is held at zero.
    np.testing.assert_allclose(new, old, atol=1e-6)


def evidence(ndvi: tuple[float, float], ndwi: tuple[float, float], ndbi: tuple[float, float], nbr: tuple[float, float]) -> EventSpectralEvidence:
    return EventSpectralEvidence(
        before_ndvi_mean=ndvi[0], after_ndvi_mean=ndvi[1], ndvi_delta=ndvi[1] - ndvi[0],
        before_ndwi_mean=ndwi[0], after_ndwi_mean=ndwi[1], ndwi_delta=ndwi[1] - ndwi[0],
        before_built_up_score=ndbi[0], after_built_up_score=ndbi[1], built_up_delta=ndbi[1] - ndbi[0],
        before_nbr_mean=nbr[0], after_nbr_mean=nbr[1], nbr_delta=nbr[1] - nbr[0],
        valid_pixel_count=400,
        total_event_pixel_count=400,
        valid_pixel_coverage=1.0,
        before_rgb_patch=None,
        after_rgb_patch=None,
        patch_valid_mask=None,
        index_availability={},
        notes=[],
    )


# Values measured from real scenes of the public case studies.
@pytest.mark.parametrize(
    ("label", "pattern", "measured"),
    [
        ("vegetation_decrease", "burn_signature", evidence((0.67, 0.18), (-0.62, -0.28), (-0.13, 0.30), (0.38, -0.31))),
        ("vegetation_decrease", "cleared_or_built", evidence((0.68, 0.10), (-0.60, -0.20), (-0.16, 0.06), (0.39, 0.04))),
        ("water_contraction", None, evidence((-0.40, 0.12), (0.69, -0.25), (-0.30, 0.05), (0.30, 0.02))),
        ("vegetation_increase", None, evidence((0.08, 0.45), (-0.12, -0.42), (0.10, -0.12), (0.05, 0.30))),
    ],
)
def test_labels_match_real_places(label: str, pattern: str | None, measured: EventSpectralEvidence) -> None:
    outcome = infer_semantic_change(spectral=measured, embedding_distance=None, baseline_land_cover=None)
    assert outcome.semantic_label == label
    assert outcome.diagnostics["surface_pattern"] == pattern


def test_dry_land_is_never_called_water() -> None:
    desert = evidence((0.12, 0.08), (-0.35, -0.05), (0.02, 0.03), (0.05, 0.04))
    outcome = infer_semantic_change(spectral=desert, embedding_distance=None, baseline_land_cover=None)
    assert not outcome.semantic_label.startswith("water")


def test_example_settings_start_the_app(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import Settings

    monkeypatch.setenv("ARGUS_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    assert Settings().argus_allowed_origins == ["http://localhost:3000", "http://127.0.0.1:3000"]


def test_labels_work_without_the_optional_embedding_packages(monkeypatch: pytest.MonkeyPatch) -> None:
    import sys

    from app.semantic import SemanticModelNotInstalledError, compute_embedding_change
    from app.semantic.model import _load_model

    monkeypatch.setitem(sys.modules, "torch", None)
    _load_model.cache_clear()
    patch = np.zeros((3, 8, 8), dtype=np.float32)
    with pytest.raises(SemanticModelNotInstalledError):
        compute_embedding_change(before_rgb_patch=patch, after_rgb_patch=patch, valid_mask=np.ones((8, 8), dtype=bool))
