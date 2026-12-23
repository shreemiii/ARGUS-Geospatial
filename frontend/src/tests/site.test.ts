import { describe, expect, it, vi } from "vitest";

import { fromQuery, DEFAULT_REQUEST, problemWith, toBody, toQuery, windowDates } from "@/public-site/analysis-request";
import { requestAnalysis } from "@/public-site/analyze-client";
import { toCsv, toGeoJson } from "@/public-site/export-events";
import { formatArea, formatDay, formatGap, formatShare } from "@/public-site/format";
import { clampView, eventShape, fullView, makeProjector, placeImage, UNITS, viewForBox, zoomAt } from "@/public-site/geo";
import { eventHint, eventName } from "@/public-site/labels";
import { groundTrack } from "@/public-site/orbit";
import type { Analysis, AnalysisEvent, Corners } from "@/public-site/types";
import { readWatchlist, withPlace, writeWatchlist } from "@/public-site/watchlist";

const corners: Corners = [[10, 21], [11, 21], [11, 20], [10, 20]];
const event = {
  id: "e1",
  geometry: { type: "Polygon", coordinates: [[[10.2, 20.8], [10.4, 20.8], [10.4, 20.6], [10.2, 20.8]]] },
  point: [10.3, 20.7],
  area_m2: 12_500,
  mean_change_score: 0.6,
  confidence: 0.8,
  severity: "high",
  label: "vegetation_decrease",
  label_confidence: 0.7,
  pattern: "burn_signature",
  signals: { vegetation_decrease: 0.9 },
  indices: { ndvi: [0.6, 0.1], ndwi: [-0.4, -0.2], ndbi: [null, null], nbr: [0.4, -0.2] },
} satisfies AnalysisEvent;
const analysis = { events: [event], before: { acquired_at: "2023-01-01T00:00:00Z" }, after: { acquired_at: "2024-01-01T00:00:00Z" } } as unknown as Analysis;

describe("map geometry", () => {
  it("puts the corners of the reference image on the corners of the viewer", () => {
    const project = makeProjector(corners);
    expect(project([10, 21]).map(Math.abs)).toEqual([0, 0]);
    expect(project([11, 20]).map(Math.round)).toEqual([UNITS, UNITS]);
  });

  it("lines up an image that covers a different area", () => {
    expect(placeImage(corners, corners)).toBe("matrix(1 0 0 1 0 0)");
    expect(placeImage([[10, 21], [10.5, 21], [10.5, 20.5], [10, 20.5]], corners)).toBe("matrix(0.5 0 0 0.5 0 0)");
  });

  it("outlines an event and measures its box", () => {
    const shape = eventShape(event, makeProjector(corners));
    expect(shape.path.startsWith("M200.0 200.0L")).toBe(true);
    expect(shape.box.map(Math.round)).toEqual([200, 200, 400, 400]);
  });

  it("never shows anything outside the image", () => {
    for (const aspect of [0.7, 1, 1.9]) {
      const view = clampView({ x: -500, y: 5000, width: 300 }, aspect);
      expect(view.x - view.width / 2).toBeGreaterThanOrEqual(0);
      expect(view.y + view.width / aspect / 2).toBeLessThanOrEqual(UNITS + 1e-6);
      const full = fullView(aspect);
      expect(Math.max(full.width, full.width / aspect)).toBeCloseTo(UNITS);
    }
  });

  it("keeps the point under the cursor in place while zooming", () => {
    const view = viewForBox([400, 400, 600, 600], 1);
    const before = view.x + (0.25 - 0.5) * view.width;
    const zoomed = zoomAt(view, 2, 0.25, 0.5, 1);
    expect(zoomed.x + (0.25 - 0.5) * zoomed.width).toBeCloseTo(before);
    expect(zoomed.width).toBeCloseTo(view.width / 2);
  });
});

describe("labels and numbers", () => {
  it("offers a burn-like signal as a hint, not as the name", () => {
    expect(eventName(event)).toBe("Vegetation lost");
    expect(eventHint(event)?.name).toBe("Burn-like signal");
    expect(eventHint({ label: "water_contraction", pattern: "burn_signature" })).toBeNull();
    expect(eventName({ label: "something_new" })).toBe("Not certain");
  });

  it("formats areas, shares and dates for people", () => {
    expect(formatArea(12_500)).toBe("1.25 ha");
    expect(formatArea(62_300_000)).toBe("62.3 km²");
    expect(formatShare(0.0004)).toBe("<0.1%");
    expect(formatShare(0.515)).toBe("52%");
    expect(formatDay("2023-08-17T23:59:00+00:00")).toBe("Aug 17, 2023");
    expect(formatGap("2023-08-23T00:00:00Z", "2023-09-22T00:00:00Z")).toBe("30 days apart");
  });

  it("exports every event with its evidence", () => {
    const [header, row] = toCsv(analysis).trim().split("\n").map((line) => line.split(","));
    expect(row).toHaveLength(header.length);
    expect(row[header.indexOf("ndbi_before")]).toBe("");
    expect(row[header.indexOf("ndvi_after")]).toBe("0.1");
    expect(toGeoJson(analysis).features[0]).toMatchObject({ id: "e1", properties: { hint: "Burn-like signal", longitude: 10.3 } });
  });
});

describe("analysis requests", () => {
  const today = new Date("2026-12-23T12:00:00Z");

  it("turns months into a window that never reaches into the future", () => {
    expect(windowDates("2024-01", 2, today)).toEqual({ start: "2024-01-01", end: "2024-02-29" });
    expect(windowDates("2026-12", 3, today).end).toBe("2026-12-23");
  });

  it("explains what is wrong with a request", () => {
    expect(problemWith(DEFAULT_REQUEST, today)).toBeNull();
    expect(problemWith({ ...DEFAULT_REQUEST, from: "2016-01" }, today)).toMatch(/April 2017/);
    expect(problemWith({ ...DEFAULT_REQUEST, to: "2027-02" }, today)).toMatch(/future/);
    expect(problemWith({ ...DEFAULT_REQUEST, to: "2018-10" }, today)).toMatch(/after the first/);
    expect(problemWith({ ...DEFAULT_REQUEST, latitude: 80 }, today)).toMatch(/pole/);
  });

  it("survives a round trip through a shared link and rejects broken ones", () => {
    expect(fromQuery(toQuery(DEFAULT_REQUEST))).toEqual(DEFAULT_REQUEST);
    expect(fromQuery("")).toBeNull();
    expect(fromQuery(toQuery({ ...DEFAULT_REQUEST, sizeKm: 500 }))).toBeNull();
    expect(toBody(DEFAULT_REQUEST, today).before).toEqual({ start: "2018-09-01", end: "2018-10-31" });
  });

  const answer = (body: string, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));

  it("reports each stage and returns the result", async () => {
    answer('{"type":"stage","stage":"searching"}\n{"type":"waiting"}\n{"type":"result","analysis":{"events":[]},"images":{"after":"x"}}\n');
    const stages: string[] = [];
    const result = await requestAnalysis("", {}, (stage) => stages.push(stage), new AbortController().signal);
    expect(stages).toEqual(["searching"]);
    expect(result.images.after).toBe("x");
  });

  it("passes on the reason when the service cannot answer", async () => {
    const run = () => requestAnalysis("", {}, () => undefined, new AbortController().signal);
    answer('{"type":"error","message":"Too cloudy"}\n');
    await expect(run()).rejects.toThrow("Too cloudy");
    answer('{"detail":"Please wait"}', 429);
    await expect(run()).rejects.toThrow("Please wait");
    answer('{"type":"stage","stage":"searching"}\n');
    await expect(run()).rejects.toThrow(/closed before/);
  });
});

describe("watchlist", () => {
  it("keeps one entry per place and ignores damaged storage", () => {
    let stored: string | null = null;
    const storage = { getItem: () => stored, setItem: (_key: string, value: string) => void (stored = value) };
    const place = { ...DEFAULT_REQUEST, changedFraction: 0.5, changedArea: 10, checkedAt: "2026-12-23T00:00:00Z" };
    writeWatchlist(storage, withPlace(withPlace([], place), { ...place, changedFraction: 0.6 }));
    expect(readWatchlist(storage).map((item) => item.changedFraction)).toEqual([0.6]);
    stored = "{broken";
    expect(readWatchlist(storage)).toEqual([]);
  });
});

describe("satellite path", () => {
  it("reaches near the poles and never jumps", () => {
    const track = groundTrack(0, 2);
    expect(Math.max(...track.map((point) => point[1]))).toBeCloseTo(81.4, 0);
    for (let index = 1; index < track.length; index += 1) {
      expect(Math.abs(track[index][0] - track[index - 1][0])).toBeLessThan(60);
    }
  });
});
