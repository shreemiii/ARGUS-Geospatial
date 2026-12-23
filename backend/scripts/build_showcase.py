"""Build the public case studies from real Sentinel-2 scenes.

    python scripts/build_showcase.py                 # every case
    python scripts/build_showcase.py lahaina derna   # some of them

Reads scripts/showcase.json and writes frontend/public/showcase/. No key or database is needed.
Downloads are cached per case only while the script runs.
"""

from __future__ import annotations

import json
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from datetime import date
from pathlib import Path
from typing import Any

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.public.area_analysis import (  # noqa: E402
    PreparedScene,
    _read_display,
    analyze_area,
    prepare_scene,
    raster_corners,
    render_true_color,
    scene_index_means,
    square_around,
)
from app.public.main import THRESHOLD  # noqa: E402
from app.public.scenes import rank_scenes  # noqa: E402
from app.satellite.planetary_computer import PlanetaryComputerProvider  # noqa: E402

OUTPUT = BACKEND.parent / "frontend" / "public" / "showcase"
SCENE_ATTEMPTS = 4
FRAME_SIZE = 640
MAXIMUM_FRAME_CLOUD = 0.12


def clearest(case: dict[str, Any], window: list[str], directory: Path, tile: str | None) -> PreparedScene | None:
    geometry = square_around(*case["center"], case["size_km"])
    start, end = (date.fromisoformat(value) for value in window)
    found = rank_scenes(PlanetaryComputerProvider(), geometry=geometry, start=start, end=end, preferred_tile=tile)
    best: PreparedScene | None = None
    for attempt, observation in enumerate(found[:SCENE_ATTEMPTS]):
        scene = prepare_scene(geometry=geometry, observation=observation, directory=directory / str(attempt))
        if best is None or scene.result.cloud_fraction < best.result.cloud_fraction:
            best = scene
        if best.result.cloud_fraction < 0.005:
            break
    return best


def build(case: dict[str, Any]) -> dict[str, Any]:
    target = OUTPUT / case["id"]
    target.mkdir(parents=True, exist_ok=True)
    for stale in target.iterdir():
        stale.unlink()

    with tempfile.TemporaryDirectory(prefix="showcase-") as temporary:
        work = Path(temporary)
        before = clearest(case, case["before"], work / "before", None)
        if before is None:
            raise RuntimeError(f"{case['id']}: no scene for the first window")
        tile = before.observation["metadata"].get("s2:mgrs_tile")
        after = clearest(case, case["after"], work / "after", tile)
        if after is None:
            raise RuntimeError(f"{case['id']}: no scene for the second window")

        analysis, layers = analyze_area(
            geometry=square_around(*case["center"], case["size_km"]),
            before=before,
            after=after,
            directory=work / "result",
            threshold=THRESHOLD,
            minimum_change_area_m2=case["minimum_area_m2"],
            maximum_events=60,
        )
        for name, image in layers.items():
            image.save(target / f"{name}.webp", quality=86, method=6)
        layers["after"].convert("RGB").resize((480, 480)).save(target / "card.webp", quality=80, method=6)
        layers["before"].convert("RGB").resize((480, 480)).save(target / "card-before.webp", quality=80, method=6)

        frames = []
        for index, window in enumerate(case["frames"]):
            scene = next((item for item in (before, after) if window in (case["before"], case["after"]) and _inside(item, window)), None)
            scene = scene or clearest(case, window, work / f"frame{index}", tile)
            if scene is None or scene.result.cloud_fraction > MAXIMUM_FRAME_CLOUD:
                continue
            stack = _read_display(scene)
            image = render_true_color(stack, analysis["exposure"])
            image.thumbnail((FRAME_SIZE, FRAME_SIZE))
            name = f"frame-{len(frames):02d}.webp"
            image.save(target / name, quality=80, method=6)
            frames.append(
                {
                    "image": name,
                    "acquired_at": scene.observation["acquired_at"].isoformat(),
                    "corners": raster_corners(scene.result.storage_path),
                    "indices": scene_index_means(scene, stack),
                }
            )

    details = {key: case[key] for key in ("id", "title", "place", "theme", "center", "size_km", "headline", "context", "source")}
    for event in analysis["events"]:
        event["geometry"] = _rounded(event["geometry"])
    payload = {**details, "layers": sorted(layers), "frames": frames, "analysis": analysis}
    (target / "case.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return {
        **details,
        "before_date": analysis["before"]["acquired_at"],
        "after_date": analysis["after"]["acquired_at"],
        "changed_area_m2": analysis["summary"]["changed_area_m2"],
        "changed_fraction": analysis["summary"]["changed_fraction"],
        "event_count": analysis["summary"]["event_count"],
        "frame_count": len(frames),
    }


def _inside(scene: PreparedScene, window: list[str]) -> bool:
    return window[0] <= scene.observation["acquired_at"].date().isoformat() <= window[1]


def _rounded(value: Any) -> Any:
    if isinstance(value, float):
        return round(value, 6)
    if isinstance(value, (list, tuple)):
        return [_rounded(item) for item in value]
    if isinstance(value, dict):
        return {key: _rounded(item) for key, item in value.items()}
    return value


def main() -> None:
    cases = json.loads((BACKEND / "scripts" / "showcase.json").read_text(encoding="utf-8"))
    wanted = set(sys.argv[1:])
    selected = [case for case in cases if not wanted or case["id"] in wanted]
    with ProcessPoolExecutor(max_workers=5) as executor:
        built = {}
        for entry in executor.map(build, selected):
            built[entry["id"]] = entry
            print(entry["id"], entry["before_date"][:10], entry["after_date"][:10], entry["event_count"], "changes", entry["frame_count"], "frames", f"{entry['changed_fraction']:.3f}", flush=True)

    index_path = OUTPUT / "index.json"
    known = {entry["id"]: entry for entry in json.loads(index_path.read_text(encoding="utf-8"))} if index_path.exists() else {}
    known.update(built)
    ordered = [known[case["id"]] for case in cases if case["id"] in known]
    index_path.write_text(json.dumps(ordered, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
