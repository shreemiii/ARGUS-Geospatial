import { eventHint, eventName } from "./labels";
import type { Analysis } from "./types";

export function toGeoJson(analysis: Analysis) {
  return {
    type: "FeatureCollection",
    features: analysis.events.map(({ geometry, indices, signals, point, ...rest }) => ({
      type: "Feature",
      id: rest.id,
      geometry,
      properties: {
        ...rest,
        name: eventName(rest),
        hint: eventHint(rest)?.name ?? null,
        longitude: point[0],
        latitude: point[1],
        before: analysis.before.acquired_at,
        after: analysis.after.acquired_at,
        indices,
        signals,
      },
    })),
  };
}

const COLUMNS = ["id", "change", "longitude", "latitude", "area_m2", "severity", "confidence", "change_score"];
const INDICES = ["ndvi", "ndwi", "ndbi", "nbr"] as const;

export function toCsv(analysis: Analysis): string {
  const header = [...COLUMNS, ...INDICES.flatMap((name) => [`${name}_before`, `${name}_after`])];
  const rows = analysis.events.map((event) => [
    event.id,
    eventName(event),
    event.point[0],
    event.point[1],
    event.area_m2,
    event.severity,
    event.confidence,
    event.mean_change_score,
    ...INDICES.flatMap((name) => event.indices[name].map((value) => value ?? "")),
  ]);
  return `${[header, ...rows].map((row) => row.join(",")).join("\n")}\n`;
}

export function saveFile(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
