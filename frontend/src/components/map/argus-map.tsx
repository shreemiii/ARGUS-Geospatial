"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import clsx from "clsx";
import type { FeatureCollection as GeoJsonFeatureCollection, Geometry } from "geojson";
import * as maplibregl from "@/lib/maplibre";
import type { LngLatBoundsLike, Map } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";

import { formatArea, formatPercent } from "@/lib/format";
import { bboxFromGeometry } from "@/lib/map";
import { motionDuration, prefersReducedMotion } from "@/lib/motion";
import type { ChangeEvent, Monitor } from "@/types/api";

import { MAP_STYLE } from "@/lib/constants";

type ArgusMapProps = {
  monitor?: Monitor | null;
  events?: ChangeEvent[];
  selectedEventId?: string | null;
  onSelectEvent?: (eventId: string) => void;
  className?: string;
  initialCenter?: [number, number];
  initialZoom?: number;
  interactive?: boolean;
  ambientMotion?: boolean;
  fitOnSelection?: boolean;
  showMonitor?: boolean;
  showEvents?: boolean;
  eventColorMode?: "severity" | "semantic";
  focusNonce?: number;
};

const MONITOR_SOURCE_ID = "argus-monitor-source";
const EVENTS_SOURCE_ID = "argus-events-source";

const SEVERITY_FILL_COLOR_EXPRESSION: maplibregl.ExpressionSpecification = [
  "match",
  ["get", "severity"],
  "critical",
  "#ff7f7f",
  "high",
  "#ff9a63",
  "medium",
  "#edbf65",
  "#59c794",
];

const SEMANTIC_FILL_COLOR_EXPRESSION: maplibregl.ExpressionSpecification = [
  "match",
  ["coalesce", ["get", "semantic_label"], "uncertain"],
  "vegetation_decrease",
  "#de5f72",
  "vegetation_increase",
  "#4ccf7f",
  "built_area_increase",
  "#8fa5ff",
  "built_area_decrease",
  "#6b7bb7",
  "water_expansion",
  "#42d4ff",
  "water_contraction",
  "#207ea8",
  "bare_ground_increase",
  "#c7925c",
  "bare_ground_decrease",
  "#7f9f5b",
  "mixed_change",
  "#d996ff",
  "uncertain",
  "#9fabc0",
  "#9fabc0",
];

function eventFillColorExpression(mode: "severity" | "semantic"): maplibregl.ExpressionSpecification {
  return mode === "semantic" ? SEMANTIC_FILL_COLOR_EXPRESSION : SEVERITY_FILL_COLOR_EXPRESSION;
}

function buildMonitorGeoJson(monitor?: Monitor | null): GeoJsonFeatureCollection {
  if (!monitor) {
    return { type: "FeatureCollection", features: [] };
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: monitor.id,
        geometry: monitor.geometry as unknown as Geometry,
        properties: {
          id: monitor.id,
          name: monitor.name,
        },
      },
    ],
  };
}

function buildEventsGeoJson(events: ChangeEvent[] = []): GeoJsonFeatureCollection {
  return {
    type: "FeatureCollection",
    features: events.map((event) => ({
      type: "Feature",
      id: event.id,
      geometry: event.geometry as unknown as Geometry,
        properties: {
          id: event.id,
          severity: event.severity,
          semantic_label: event.semantic_label,
          semantic_confidence: event.semantic_confidence,
          confidence: event.confidence,
          status: event.status,
          area_m2: event.area_m2,
      },
    })),
  };
}

function toBounds(bbox: [number, number, number, number]): LngLatBoundsLike {
  return [
    [bbox[0], bbox[1]],
    [bbox[2], bbox[3]],
  ];
}

type MapState = {
  monitorCollection: GeoJsonFeatureCollection;
  eventsCollection: GeoJsonFeatureCollection;
  selectedEventId?: string | null;
  eventColorMode: "severity" | "semantic";
  showEvents: boolean;
  showMonitor: boolean;
};

const EMPTY: GeoJsonFeatureCollection = { type: "FeatureCollection", features: [] };

function addLayers(map: Map) {
  map.addSource(MONITOR_SOURCE_ID, { type: "geojson", data: EMPTY });
  map.addSource(EVENTS_SOURCE_ID, { type: "geojson", data: EMPTY });
  map.addLayer({ id: "monitor-fill", type: "fill", source: MONITOR_SOURCE_ID, paint: { "fill-color": "#9fd0f8", "fill-opacity": 0.12 } });
  map.addLayer({
    id: "monitor-outline",
    type: "line",
    source: MONITOR_SOURCE_ID,
    paint: { "line-color": "#e8c26a", "line-width": 1.7, "line-opacity": 0.9 },
  });
  map.addLayer({ id: "events-fill", type: "fill", source: EVENTS_SOURCE_ID });
  map.addLayer({
    id: "events-selected-fill",
    type: "fill",
    source: EVENTS_SOURCE_ID,
    paint: { "fill-color": "#9fd0f8", "fill-opacity": 0.32 },
  });
  map.addLayer({
    id: "events-outline",
    type: "line",
    source: EVENTS_SOURCE_ID,
    paint: { "line-color": "rgba(245, 249, 255, 0.82)", "line-width": 1 },
  });
  map.addLayer({
    id: "events-selected",
    type: "line",
    source: EVENTS_SOURCE_ID,
    paint: { "line-color": "#ffffff", "line-width": 3.5, "line-opacity": 0.95 },
  });
}

function applyState(map: Map, state: MapState) {
  (map.getSource(MONITOR_SOURCE_ID) as maplibregl.GeoJSONSource).setData(state.monitorCollection);
  (map.getSource(EVENTS_SOURCE_ID) as maplibregl.GeoJSONSource).setData(state.eventsCollection);

  const isSelected: maplibregl.FilterSpecification = ["==", ["get", "id"], state.selectedEventId ?? ""];
  map.setFilter("events-selected", isSelected);
  map.setFilter("events-selected-fill", isSelected);
  map.setPaintProperty("events-fill", "fill-color", eventFillColorExpression(state.eventColorMode));
  map.setPaintProperty("events-fill", "fill-opacity", state.selectedEventId ? 0.15 : 0.3);
  map.setPaintProperty("events-outline", "line-opacity", state.selectedEventId ? 0.5 : 0.75);

  for (const id of ["monitor-fill", "monitor-outline"]) {
    map.setLayoutProperty(id, "visibility", state.showMonitor ? "visible" : "none");
  }
  for (const id of ["events-fill", "events-selected-fill", "events-outline", "events-selected"]) {
    map.setLayoutProperty(id, "visibility", state.showEvents ? "visible" : "none");
  }
}

function popupContent(props: Record<string, unknown>): HTMLElement {
  const percent = (value: unknown) => (value !== undefined && Number.isFinite(Number(value)) ? formatPercent(Number(value) * 100, 1) : "—");
  const area = Number(props.area_m2);
  const rows = [
    `Event ${String(props.id ?? "unknown").slice(0, 8)}`,
    `Severity: ${String(props.severity ?? "—")}`,
    `Label: ${String(props.semantic_label ?? "—").replaceAll("_", " ")}`,
    `Label confidence: ${percent(props.semantic_confidence)}`,
    `Confidence: ${percent(props.confidence)}`,
    `Area: ${Number.isFinite(area) ? formatArea(area) : "—"}`,
  ];
  const root = document.createElement("div");
  for (const text of rows) {
    const line = document.createElement("div");
    line.textContent = text;
    root.append(line);
  }
  return root;
}

export function ArgusMap({
  monitor,
  events = [],
  selectedEventId,
  onSelectEvent,
  className,
  initialCenter = [-80.84, 35.23],
  initialZoom = 9,
  interactive = true,
  ambientMotion = false,
  fitOnSelection = true,
  showMonitor = true,
  showEvents = true,
  eventColorMode = "severity",
  focusNonce,
}: ArgusMapProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);

  const monitorCollection = useMemo(() => buildMonitorGeoJson(monitor), [monitor]);
  const eventsCollection = useMemo(() => buildEventsGeoJson(events), [events]);

  // The map is created once. Everything that can change afterwards is read from here, so that
  // selecting an event updates the layers and does not reload the whole map.
  const latest = useRef({ monitorCollection, eventsCollection, selectedEventId, eventColorMode, showEvents, showMonitor, onSelectEvent });
  const startRef = useRef({ center: initialCenter, zoom: initialZoom });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    latest.current = { monitorCollection, eventsCollection, selectedEventId, eventColorMode, showEvents, showMonitor, onSelectEvent };
    if (ready && mapRef.current) {
      applyState(mapRef.current, latest.current);
    }
  }, [ready, eventColorMode, eventsCollection, monitorCollection, onSelectEvent, selectedEventId, showEvents, showMonitor]);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    const reduceMotion = prefersReducedMotion();
    const { center, zoom } = startRef.current;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center,
      zoom,
      bearing: ambientMotion ? -4 : 0,
      pitch: ambientMotion ? 22 : 0,
      dragRotate: interactive,
      interactive,
      scrollZoom: interactive,
      doubleClickZoom: interactive,
      touchZoomRotate: interactive,
      attributionControl: {},
    });
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false });
    mapRef.current = map;

    if (interactive) {
      map.addControl(new maplibregl.NavigationControl(), "top-right");
    }

    let ambientTimer: number | null = null;
    if (ambientMotion && !interactive && !reduceMotion) {
      let tick = 0;
      ambientTimer = window.setInterval(() => {
        tick += 1;
        map.easeTo({
          center: [center[0] + Math.sin(tick / 2.2) * 5.5, center[1] + Math.cos(tick / 2.8) * 1.8],
          bearing: -4 + Math.sin(tick / 2.4) * 3,
          duration: motionDuration(3200, 0, reduceMotion),
          essential: true,
        });
      }, 3600);
    }

    // MapLibre skips the first size change it sees, which is the one that happens when a
    // resizable panel gets its real width.
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(containerRef.current);

    map.on("load", () => {
      addLayers(map);
      setReady(true);
    });

    map.on("click", "events-fill", (ev) => {
      const eventId: unknown = ev.features?.[0]?.properties?.id;
      if (typeof eventId === "string") {
        latest.current.onSelectEvent?.(eventId);
      }
    });

    map.on("mousemove", "events-fill", (ev) => {
      const props = ev.features?.[0]?.properties;
      if (!props) {
        return;
      }
      map.getCanvas().style.cursor = "pointer";
      popup.setLngLat(ev.lngLat).setDOMContent(popupContent(props)).addTo(map);
    });

    map.on("mouseleave", "events-fill", () => {
      map.getCanvas().style.cursor = "";
      popup.remove();
    });

    return () => {
      if (ambientTimer !== null) {
        window.clearInterval(ambientTimer);
      }
      observer.disconnect();
      popup.remove();
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, [ambientMotion, interactive]);

  useEffect(() => {
    if (!fitOnSelection) {
      return;
    }

    const map = mapRef.current;
    if (!map || !ready) {
      return;
    }

    const selectedEvent = selectedEventId ? events.find((item) => item.id === selectedEventId) ?? null : null;
    const targetGeometry = selectedEvent?.geometry ?? monitor?.geometry;

    if (!targetGeometry) {
      return;
    }

    const bbox = bboxFromGeometry(targetGeometry);
    if (!bbox) {
      return;
    }

    map.fitBounds(toBounds(bbox), {
      padding: 56,
      duration: motionDuration(620, 0, prefersReducedMotion()),
      maxZoom: selectedEvent ? 15 : 14,
      essential: true,
    });

    if (map.getLayer("events-selected") && selectedEvent) {
      map.setPaintProperty("events-selected", "line-width", 5.5);
      window.setTimeout(() => {
        const currentMap = mapRef.current;
        if (!currentMap || !currentMap.getLayer("events-selected")) {
          return;
        }
        currentMap.setPaintProperty("events-selected", "line-width", 3.5);
      }, 500);
    }
  }, [events, fitOnSelection, focusNonce, monitor?.geometry, ready, selectedEventId]);

  return (
    <div ref={rootRef} className={clsx("relative min-h-[360px] overflow-hidden rounded-xl border border-argus-border", className)}>
      {/* MapLibre sets position: relative on its own element, so the sizing has to sit on a parent. */}
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" aria-label="ARGUS map" />
      </div>
      <div className="pointer-events-none absolute inset-0 argus-map-vignette" />
      <div className="pointer-events-none absolute inset-0 argus-scan-sweep opacity-35" />
    </div>
  );
}
