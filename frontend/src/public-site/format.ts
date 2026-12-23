const day = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", timeZone: "UTC" });

/** Satellite dates are UTC. Showing them in local time could name the wrong day. */
export function formatDay(iso: string): string {
  return day.format(new Date(iso));
}

export function formatMonth(iso: string): string {
  return month.format(new Date(iso));
}

function short(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: value >= 100 ? 0 : value >= 10 ? 1 : 2 });
}

export function formatArea(squareMeters: number): string {
  return squareMeters >= 1_000_000 ? `${short(squareMeters / 1_000_000)} km²` : `${short(squareMeters / 10_000)} ha`;
}

export function formatAcres(squareMeters: number): string {
  return `${short(squareMeters / 4046.856)} acres`;
}

export function formatShare(fraction: number): string {
  const percent = fraction * 100;
  if (percent > 0 && percent < 0.1) {
    return "<0.1%";
  }
  return `${percent.toFixed(percent < 10 ? 1 : 0)}%`;
}

export function formatPoint([longitude, latitude]: [number, number]): string {
  const part = (value: number, positive: string, negative: string) =>
    `${Math.abs(value).toFixed(4)}° ${value >= 0 ? positive : negative}`;
  return `${part(latitude, "N", "S")}, ${part(longitude, "E", "W")}`;
}

export function formatGap(from: string, to: string): string {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
  if (days < 60) {
    return `${days} days apart`;
  }
  const months = Math.round(days / 30.44);
  return months < 24 ? `${months} months apart` : `${(days / 365.25).toFixed(1).replace(/\.0$/, "")} years apart`;
}
