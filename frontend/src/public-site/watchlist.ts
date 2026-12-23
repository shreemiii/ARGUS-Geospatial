import type { AnalysisRequest } from "./analysis-request";

export type SavedPlace = AnalysisRequest & { changedFraction: number; changedArea: number; checkedAt: string };

const KEY = "argus-watchlist";
const LIMIT = 24;

export function readWatchlist(storage: Pick<Storage, "getItem">): SavedPlace[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? (value.filter((item) => typeof item?.longitude === "number" && typeof item?.from === "string") as SavedPlace[]) : [];
  } catch {
    return [];
  }
}

export function samePlace(left: AnalysisRequest, right: AnalysisRequest): boolean {
  return (
    Math.abs(left.longitude - right.longitude) < 0.0005 &&
    Math.abs(left.latitude - right.latitude) < 0.0005 &&
    left.sizeKm === right.sizeKm
  );
}

export function withPlace(places: SavedPlace[], place: SavedPlace): SavedPlace[] {
  return [place, ...places.filter((item) => !samePlace(item, place))].slice(0, LIMIT);
}

export function writeWatchlist(storage: Pick<Storage, "setItem">, places: SavedPlace[]): void {
  try {
    storage.setItem(KEY, JSON.stringify(places));
  } catch {
    // Private windows can refuse storage. The list then lasts until the page closes.
  }
}
