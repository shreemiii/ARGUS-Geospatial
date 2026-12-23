"use client";

import { useState } from "react";

import { formatArea, formatDay, formatMonth, formatShare } from "./format";
import { describeLabel, FAMILIES, FAMILY_ORDER, INDEX_NAMES } from "./labels";
import type { Analysis, AnalysisEvent, Frame, IndexName, SceneIndices } from "./types";

/** Area by kind of change: one bar, with a labelled row for each part. */
export function FamilyBreakdown({
  events,
  active,
  onToggle,
}: {
  events: AnalysisEvent[];
  active: string | null;
  onToggle: (family: string | null) => void;
}) {
  const totals = FAMILY_ORDER.map((id) => {
    const members = events.filter((event) => describeLabel(event.label).family === id);
    return { id, count: members.length, area: members.reduce((sum, event) => sum + event.area_m2, 0) };
  }).filter((row) => row.count > 0);
  const total = totals.reduce((sum, row) => sum + row.area, 0);
  if (!total) {
    return null;
  }

  return (
    <div className="breakdown">
      <div className="breakdown-bar" aria-hidden>
        {totals.map((row) => (
          <span
            key={row.id}
            style={{ flexGrow: row.area / total, background: FAMILIES[row.id].color, opacity: active && active !== row.id ? 0.25 : 1 }}
          />
        ))}
      </div>
      <ul>
        {totals.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              aria-pressed={active === row.id}
              onClick={() => onToggle(active === row.id ? null : row.id)}
            >
              <i style={{ background: FAMILIES[row.id].color }} />
              <span>{FAMILIES[row.id].name}</span>
              <b>{formatArea(row.area)}</b>
              <small>{formatShare(row.area / total)}</small>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Each index before and after, on the same scale from -1 to 1. */
export function Fingerprint({ event, before, after }: { event: AnalysisEvent; before: string; after: string }) {
  const position = (value: number) => `${((Math.min(1, Math.max(-1, value)) + 1) / 2) * 100}%`;
  return (
    <div className="fingerprint">
      <p className="key">
        <span><i className="dot-before" /> {formatDay(before)}</span>
        <span><i className="dot-after" /> {formatDay(after)}</span>
      </p>
      {(Object.keys(INDEX_NAMES) as IndexName[]).map((name) => {
        const [from, to] = event.indices[name];
        if (from === null || to === null) {
          return null;
        }
        return (
          <div className="fingerprint-row" key={name} title={`${INDEX_NAMES[name].short}: ${INDEX_NAMES[name].detail}`}>
            <span>
              {INDEX_NAMES[name].name} <small>{INDEX_NAMES[name].short}</small>
            </span>
            <div className="track" role="img" aria-label={`${INDEX_NAMES[name].name} from ${from.toFixed(2)} to ${to.toFixed(2)}`}>
              <em />
              <u style={{ left: position(Math.min(from, to)), right: `calc(100% - ${position(Math.max(from, to))})` }} />
              <i className="dot-before" style={{ left: position(from) }} />
              <i className="dot-after" style={{ left: position(to) }} />
            </div>
            <b>{to - from >= 0 ? "+" : "−"}{Math.abs(to - from).toFixed(2)}</b>
          </div>
        );
      })}
    </div>
  );
}

/** How many pixels got each change score. Those past the threshold become changes. */
export function ScoreHistogram({ summary }: { summary: Analysis["summary"] }) {
  const counts = summary.score_histogram;
  const total = counts.reduce((sum, count) => sum + count, 0) || 1;
  // Square root: a linear scale would hide everything but the unchanged pixels.
  const peak = Math.sqrt(Math.max(...counts, 1));
  const [hover, setHover] = useState<number | null>(null);
  return (
    <figure className="histogram">
      <figcaption>
        {hover === null
          ? "How strongly each pixel changed"
          : `Score ${(hover / counts.length).toFixed(2)} to ${((hover + 1) / counts.length).toFixed(2)}: ${formatShare(counts[hover] / total)} of the area`}
      </figcaption>
      <div className="histogram-bars" onMouseLeave={() => setHover(null)}>
        {counts.map((count, index) => (
          <span key={index} onMouseEnter={() => setHover(index)}>
            <i
              className={(index + 0.5) / counts.length >= summary.threshold ? "is-change" : undefined}
              style={{ height: `${Math.max(count ? 2 : 0, (Math.sqrt(count) / peak) * 100)}%` }}
            />
          </span>
        ))}
        <em style={{ left: `${summary.threshold * 100}%` }}><small>counts as change</small></em>
      </div>
      <p className="histogram-axis"><span>No change</span><span>Strong change</span></p>
    </figure>
  );
}

const SERIES = {
  ndvi: { label: "Greenness", unit: "average NDVI", read: (value: SceneIndices) => value.ndvi, format: (value: number) => value.toFixed(2) },
  water: { label: "Open water", unit: "share of the area", read: (value: SceneIndices) => value.water_fraction, format: formatShare },
};

export type SeriesName = keyof typeof SERIES;

/** One measure over the frames of the time-lapse. Clicking a point shows its image. */
export function FrameChart({
  frames,
  series,
  current,
  onPick,
}: {
  frames: Frame[];
  series: SeriesName;
  current: number;
  onPick: (index: number) => void;
}) {
  const { label, unit, read, format } = SERIES[series];
  const width = 640;
  const height = 150;
  const first = Date.parse(frames[0].acquired_at);
  const span = Date.parse(frames[frames.length - 1].acquired_at) - first || 1;
  const values = frames.map((frame) => read(frame.indices) ?? 0);
  const low = Math.min(0, ...values);
  const high = Math.max(...values) * 1.12 || 1;
  const points = frames.map((frame, index) => ({
    x: 26 + ((Date.parse(frame.acquired_at) - first) / span) * (width - 52),
    y: height - 14 - ((values[index] - low) / (high - low)) * (height - 46),
  }));
  const line = points.map((point) => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join("L");
  const chosen = points[current];
  return (
    <figure className="frame-chart">
      <figcaption>
        <b>{label}</b> {unit}
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label} on ${frames.length} dates`}>
        <line x1="0" x2={width} y1={height - 14} y2={height - 14} className="base" />
        <path d={`M${points[0].x} ${height - 14}L${line}L${points[points.length - 1].x} ${height - 14}Z`} className="area" />
        <path d={`M${line}`} className="line" />
        <line x1={chosen.x} x2={chosen.x} y1={chosen.y} y2={height - 14} className="cursor" />
        {points.map((point, index) => (
          <g key={frames[index].image} onClick={() => onPick(index)} className="point">
            <rect x={point.x - 22} y="0" width="44" height={height} fill="transparent" />
            <circle cx={point.x} cy={point.y} r={index === current ? 7 : 4.5} className={index === current ? "is-current" : undefined} />
            <title>{`${formatMonth(frames[index].acquired_at)}: ${format(values[index])}`}</title>
          </g>
        ))}
        <text x={Math.min(width - 30, Math.max(30, chosen.x))} y={Math.max(13, chosen.y - 14)} textAnchor="middle">{format(values[current])}</text>
      </svg>
    </figure>
  );
}
