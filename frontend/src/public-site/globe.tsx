"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import * as maplibregl from "@/lib/maplibre";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { prefersReducedMotion } from "@/lib/motion";

import { globeStyle } from "./map-style";
import { groundTrack } from "./orbit";
import type { CaseSummary } from "./types";

type Pin = Pick<CaseSummary, "id" | "title" | "center">;

/** A slowly turning Earth with a pin per case and the path of a Sentinel-2 satellite. */
export function Globe({ pins }: { pins: Pin[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: globeStyle(),
        center: [-60, 18],
        zoom: 1,
        minZoom: 0,
        maxZoom: 4,
        scrollZoom: false,
        doubleClickZoom: false,
        touchZoomRotate: false,
        dragRotate: false,
        // One-finger drags must keep scrolling the page.
        dragPan: !window.matchMedia("(pointer: coarse)").matches,
        attributionControl: { compact: true, customAttribution: "" },
      });
    } catch {
      // No WebGL. The drawn globe behind this element stays visible.
      return;
    }

    const fit = () => map.setZoom(Math.log2(Math.min(container.clientWidth, container.clientHeight) / 162));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(container);

    const still = prefersReducedMotion();
    let visible = true;
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    watcher.observe(container);

    for (const pin of pins) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "pin";
      button.setAttribute("aria-label", `Open ${pin.title}`);
      const label = document.createElement("span");
      label.textContent = pin.title;
      button.append(document.createElement("i"), label);
      button.addEventListener("click", () => router.push(`/explore/${pin.id}`));
      new maplibregl.Marker({ element: button, opacityWhenCovered: "0" }).setLngLat(pin.center).addTo(map);
    }

    const satellite = document.createElement("div");
    satellite.className = "satellite";
    const satelliteMarker = new maplibregl.Marker({ element: satellite, opacityWhenCovered: "0" }).setLngLat([0, 0]).addTo(map);

    const track = groundTrack(-52, 2);
    let paused = false;
    // The map never counts as loaded while it turns, so the first picture is the signal to show it.
    map.on("sourcedata", (event) => {
      if (event.sourceId === "marble" && event.tile) {
        container.classList.add("is-ready");
      }
    });
    map.on("style.load", () => {
      map.addSource("track", {
        type: "geojson",
        lineMetrics: true,
        data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: track } },
      });
      map.addLayer({
        id: "track-swath",
        type: "line",
        source: "track",
        paint: { "line-color": "#9fd0f8", "line-opacity": 0.13, "line-width": 16 },
      });
      map.addLayer({
        id: "track",
        type: "line",
        source: "track",
        paint: { "line-color": "#e8c26a", "line-opacity": 0.85, "line-width": 1.4 },
      });
    });

    map.on("dragstart", () => {
      paused = true;
    });
    const enter = () => {
      paused = true;
    };
    const leave = () => {
      paused = false;
    };
    container.addEventListener("mouseenter", enter);
    container.addEventListener("mouseleave", leave);

    let frame = 0;
    let last = performance.now();
    let travelled = 0;
    const tick = (now: number) => {
      const elapsed = Math.min(100, Math.max(0, now - last));
      last = now;
      if (visible && !document.hidden) {
        travelled = (travelled + elapsed / 46_000) % 1;
        const position = travelled * (track.length - 1);
        const index = Math.floor(position);
        const [from, to] = [track[index], track[Math.min(index + 1, track.length - 1)]];
        const part = position - index;
        satelliteMarker.setLngLat([from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part]);
        if (!paused) {
          const center = map.getCenter();
          map.setCenter([center.lng + elapsed * 0.0022, center.lat]);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    if (!still) {
      frame = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      watcher.disconnect();
      container.removeEventListener("mouseenter", enter);
      container.removeEventListener("mouseleave", leave);
      map.remove();
    };
  }, [pins, router]);

  return (
    <div className="globe">
      <div className="globe-fallback" aria-hidden />
      <div ref={containerRef} className="globe-map" aria-label="Globe with the places ARGUS has analyzed" />
    </div>
  );
}
