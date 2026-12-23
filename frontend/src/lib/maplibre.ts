import { setWorkerUrl } from "maplibre-gl";

// Copied there by scripts/copy-map-worker.mjs before every build. Import maps from here, not from the package.
if (typeof window !== "undefined") {
  setWorkerUrl(new URL("/maplibre/maplibre-gl-worker.mjs", window.location.origin).href);
}

export * from "maplibre-gl";
