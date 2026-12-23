export type AnalysisRequest = {
  name: string;
  longitude: number;
  latitude: number;
  sizeKm: number;
  /** First month of each window, as YYYY-MM. */
  from: string;
  to: string;
  /** Length of each window in months. */
  months: number;
};

export const SIZES = [3, 5, 8];
export const WINDOWS = [1, 2, 3];
export const FIRST_MONTH = "2017-04";

export const DEFAULT_REQUEST: AnalysisRequest = {
  name: "Paradise, California",
  longitude: -121.61,
  latitude: 39.76,
  sizeKm: 5,
  from: "2018-09",
  to: "2019-09",
  months: 2,
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The first and last day of a window. The end is cut off at today, because the archive has no future. */
export function windowDates(startMonth: string, months: number, today: Date): { start: string; end: string } {
  const [year, month] = startMonth.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1 + months, 0));
  const end = last > today ? today : last;
  return { start: `${startMonth}-01`, end: `${end.getUTCFullYear()}-${pad(end.getUTCMonth() + 1)}-${pad(end.getUTCDate())}` };
}

export function monthOf(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

/** What is wrong with a request, in words for the visitor, or null. */
export function problemWith(request: AnalysisRequest, today: Date): string | null {
  if (request.from < FIRST_MONTH) {
    return "Imagery starts in April 2017.";
  }
  if (request.to > monthOf(today)) {
    return "The second date is in the future.";
  }
  if (windowDates(request.from, request.months, today).end >= `${request.to}-01`) {
    return "The second date must come after the first window ends.";
  }
  if (request.latitude < -70 || request.latitude > 75) {
    return "That is too close to a pole for these images.";
  }
  return null;
}

export function toBody(request: AnalysisRequest, today: Date) {
  return {
    longitude: request.longitude,
    latitude: request.latitude,
    size_km: request.sizeKm,
    before: windowDates(request.from, request.months, today),
    after: windowDates(request.to, request.months, today),
  };
}

export function toQuery(request: AnalysisRequest): string {
  return new URLSearchParams({
    place: request.name,
    lon: request.longitude.toFixed(4),
    lat: request.latitude.toFixed(4),
    km: String(request.sizeKm),
    from: request.from,
    to: request.to,
    months: String(request.months),
  }).toString();
}

const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;

/** Reads a shared link. Anything missing or out of range makes the whole link invalid. */
export function fromQuery(query: string): AnalysisRequest | null {
  const params = new URLSearchParams(query);
  const request: AnalysisRequest = {
    name: (params.get("place") ?? "").slice(0, 80) || "Shared place",
    longitude: Number(params.get("lon") ?? NaN),
    latitude: Number(params.get("lat") ?? NaN),
    sizeKm: Number(params.get("km")),
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    months: Number(params.get("months")),
  };
  const valid =
    Math.abs(request.longitude) < 180 &&
    Math.abs(request.latitude) < 85 &&
    SIZES.includes(request.sizeKm) &&
    WINDOWS.includes(request.months) &&
    MONTH.test(request.from) &&
    MONTH.test(request.to);
  return valid ? request : null;
}
