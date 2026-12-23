import type { StyleSpecification } from "maplibre-gl";

const BLUE_MARBLE = {
  type: "raster" as const,
  tiles: [
    "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg",
  ],
  tileSize: 256,
  maxzoom: 8,
  attribution: "NASA Blue Marble",
};

export function globeStyle(): StyleSpecification {
  return {
    version: 8,
    projection: { type: "globe" },
    sources: { marble: BLUE_MARBLE },
    layers: [
      { id: "ocean", type: "background", paint: { "background-color": "#0b2348" } },
      {
        id: "marble",
        type: "raster",
        source: "marble",
        paint: { "raster-saturation": -0.18, "raster-contrast": 0.12, "raster-brightness-max": 0.94, "raster-fade-duration": 300 },
      },
    ],
  };
}

export function pickerStyle(): StyleSpecification {
  const label = (id: string, classes: string[], minzoom: number, size: number) => ({
    id,
    type: "symbol" as const,
    source: "osm",
    "source-layer": "place",
    minzoom,
    filter: ["in", ["get", "class"], ["literal", classes]] as never,
    layout: {
      "text-field": ["coalesce", ["get", "name_en"], ["get", "name"]] as never,
      "text-font": ["Noto Sans Regular"],
      "text-size": size,
      "text-max-width": 8,
    },
    paint: { "text-color": "#ffffff", "text-halo-color": "rgba(6,18,41,0.85)", "text-halo-width": 1.4 },
  });

  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      marble: BLUE_MARBLE,
      sentinel: {
        type: "raster",
        tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg"],
        tileSize: 256,
        maxzoom: 14,
        attribution:
          '<a href="https://s2maps.eu">Sentinel-2 cloudless</a> by EOX (contains modified Copernicus Sentinel data 2016 &amp; 2017)',
      },
      osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    },
    layers: [
      { id: "ocean", type: "background", paint: { "background-color": "#0b2348" } },
      { id: "marble", type: "raster", source: "marble", maxzoom: 8 },
      { id: "sentinel", type: "raster", source: "sentinel", minzoom: 6, paint: { "raster-brightness-min": 0.04 } },
      label("countries", ["country"], 0, 13),
      label("cities", ["city"], 3.5, 13),
      label("towns", ["town", "village", "suburb"], 9, 12),
    ],
  };
}
