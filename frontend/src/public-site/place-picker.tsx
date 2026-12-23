"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import * as maplibregl from "@/lib/maplibre";
import { useEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "@/lib/motion";

import { pickerStyle } from "./map-style";

type Props = {
  longitude: number;
  latitude: number;
  sizeKm: number;
  onPick: (longitude: number, latitude: number) => void;
};

function square({ longitude, latitude, sizeKm }: Omit<Props, "onPick">) {
  const half = (sizeKm * 500) / 111_320;
  const wide = half / Math.max(0.05, Math.cos((latitude * Math.PI) / 180));
  const [west, east, south, north] = [longitude - wide, longitude + wide, latitude - half, latitude + half];
  return {
    bounds: [west, south, east, north] as [number, number, number, number],
    feature: {
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "Polygon" as const,
        coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
      },
    },
  };
}

export function PlacePicker({ longitude, latitude, sizeKm, onPick }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const onPickRef = useRef(onPick);
  const latest = useRef({ longitude, latitude, sizeKm });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onPickRef.current = onPick;
    latest.current = { longitude, latitude, sizeKm };
  });

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: pickerStyle(),
        bounds: square(latest.current).bounds,
        fitBoundsOptions: { padding: 90 },
        maxZoom: 15,
        cooperativeGestures: true,
        attributionControl: { compact: true },
      });
    } catch {
      const timer = setTimeout(() => setFailed(true), 0);
      return () => clearTimeout(timer);
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("style.load", () => {
      map.addSource("area", { type: "geojson", data: square(latest.current).feature });
      map.addLayer({ id: "area-fill", type: "fill", source: "area", paint: { "fill-color": "#e8c26a", "fill-opacity": 0.14 } });
      map.addLayer({ id: "area-line", type: "line", source: "area", paint: { "line-color": "#e8c26a", "line-width": 2.5 } });
    });
    map.on("click", (event) => {
      const { lng, lat } = event.lngLat.wrap();
      onPickRef.current(Number(lng.toFixed(5)), Number(lat.toFixed(5)));
    });
    map.getCanvas().style.cursor = "crosshair";
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    const area = square({ longitude, latitude, sizeKm });
    (map.getSource("area") as maplibregl.GeoJSONSource | undefined)?.setData(area.feature);
    // Keep the zoom of someone picking by hand. Move only when the area is out of sight or tiny.
    const seen = map.getBounds().contains([longitude, latitude]) && map.getZoom() > 9;
    if (!seen) {
      map.fitBounds(area.bounds, { padding: 90, duration: prefersReducedMotion() ? 0 : 1600 });
    }
  }, [longitude, latitude, sizeKm]);

  return failed ? (
    <p className="picker picker-failed">The map needs WebGL, which this browser does not offer. Search for a place instead.</p>
  ) : (
    <div ref={containerRef} className="picker" aria-label="Map. Click to choose the center of the area." />
  );
}
