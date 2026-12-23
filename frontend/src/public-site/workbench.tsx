"use client";

import { ArrowLeft, Check, Download, ExternalLink, Flame, Link2, Shapes } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { FamilyBreakdown, Fingerprint, ScoreHistogram } from "./charts";
import { saveFile, toCsv, toGeoJson } from "./export-events";
import { formatAcres, formatArea, formatDay, formatGap, formatPoint, formatShare } from "./format";
import { describeLabel, eventExplanation, eventHint, eventName, FAMILIES } from "./labels";
import type { Analysis } from "./types";
import { Viewer } from "./viewer";

const VIEWS = {
  natural: { name: "Natural", suffix: "", detail: "What the eye would see." },
  infrared: { name: "Infrared", suffix: "-infrared", detail: "Healthy plants glow red. Bare and built ground turns gray-blue." },
  shortwave: { name: "Short-wave", suffix: "-shortwave", detail: "Cuts through haze. Burned and dry ground turns pink, plants stay green." },
} as const;

type ViewName = keyof typeof VIEWS;

export function Workbench({
  analysis,
  images,
  name,
  introduce = false,
}: {
  analysis: Analysis;
  images: Record<string, string>;
  /** Used for the file names of downloads. */
  name: string;
  introduce?: boolean;
}) {
  const [view, setView] = useState<ViewName>("natural");
  const [showHeat, setShowHeat] = useState(false);
  const [showOutlines, setShowOutlines] = useState(true);
  const [family, setFamily] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [order, setOrder] = useState<"area" | "confidence">("area");
  const [copied, setCopied] = useState(false);

  const { before, after, corners, summary } = analysis;
  const available = (Object.keys(VIEWS) as ViewName[]).filter((key) => images[`after${VIEWS[key].suffix}`]);
  const { suffix } = VIEWS[view];

  const visible = useMemo(
    () =>
      analysis.events
        .filter((event) => !family || describeLabel(event.label).family === family)
        .sort((left, right) => (order === "area" ? right.area_m2 - left.area_m2 : right.confidence - left.confidence)),
    [analysis.events, family, order],
  );
  const selected = analysis.events.find((event) => event.id === selectedId) ?? null;
  const hint = selected ? eventHint(selected) : null;

  const step = useCallback(
    (direction: 1 | -1) => {
      if (!visible.length) {
        return;
      }
      const index = visible.findIndex((event) => event.id === selectedId);
      const next = index < 0 ? (direction === 1 ? 0 : visible.length - 1) : (index + direction + visible.length) % visible.length;
      setSelectedId(visible[next].id);
    },
    [selectedId, visible],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as Element | null)?.closest?.("input, select, textarea") || event.metaKey || event.ctrlKey) {
        return;
      }
      if (event.key === "]") {
        step(1);
      } else if (event.key === "[") {
        step(-1);
      } else if (event.key === "Escape") {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="bench">
      <div className="bench-stage">
        <div className="bench-bar">
          <div className="segmented" role="group" aria-label="Light">
            {available.map((key) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>
                {VIEWS[key].name}
              </button>
            ))}
          </div>
          <button type="button" className="toggle" aria-pressed={showOutlines} onClick={() => setShowOutlines((value) => !value)}>
            <Shapes size={16} aria-hidden /> Outlines
          </button>
          <button type="button" className="toggle" aria-pressed={showHeat} onClick={() => setShowHeat((value) => !value)}>
            <Flame size={16} aria-hidden /> Change map
          </button>
        </div>
        <Viewer
          before={{ url: images[`before${suffix}`], corners: corners.before }}
          after={{ url: images[`after${suffix}`], corners: corners.after }}
          heat={showHeat ? { url: images.change, corners: corners.change } : null}
          events={showOutlines ? visible : selected ? [selected] : []}
          selectedId={selectedId}
          onSelect={setSelectedId}
          beforeLabel={formatDay(before.acquired_at)}
          afterLabel={formatDay(after.acquired_at)}
          description={`Satellite images from ${formatDay(before.acquired_at)} and ${formatDay(after.acquired_at)} with ${visible.length} outlined changes`}
          introduce={introduce}
        />
        <p className="note bench-hint">
          {VIEWS[view].detail} Drag the gold line to compare. Pinch or use the buttons to zoom, and select an outline for its evidence.
        </p>
      </div>

      <div className="bench-side">
        {selected ? (
          <section className="detail" aria-live="polite">
            <div className="detail-top">
              <button type="button" className="quiet" onClick={() => setSelectedId(null)}><ArrowLeft size={16} aria-hidden /> All changes</button>
              <span className="detail-step">
                <button type="button" className="quiet" onClick={() => step(-1)}>Previous</button>
                <button type="button" className="quiet" onClick={() => step(1)}>Next</button>
              </span>
            </div>
            <h3><i style={{ background: FAMILIES[describeLabel(selected.label).family].color }} />{eventName(selected)}</h3>
            <p className="detail-area">{formatArea(selected.area_m2)} <small>{formatAcres(selected.area_m2)}</small></p>
            <p>{eventExplanation(selected)}</p>
            {hint ? <p className="hint"><b>{hint.name}.</b> {hint.detail}</p> : null}
            <h4>What the light says</h4>
            <Fingerprint event={selected} before={before.acquired_at} after={after.acquired_at} />
            <dl className="facts">
              <div><dt>Detection confidence</dt><dd>{formatShare(selected.confidence)}</dd></div>
              <div><dt>Label confidence</dt><dd>{selected.label === "uncertain" ? "No label" : formatShare(selected.label_confidence)}</dd></div>
              <div><dt>Location</dt><dd>{formatPoint(selected.point)}</dd></div>
            </dl>
            <a
              className="quiet"
              href={`https://www.openstreetmap.org/?mlat=${selected.point[1]}&mlon=${selected.point[0]}#map=15/${selected.point[1]}/${selected.point[0]}`}
              target="_blank"
              rel="noreferrer"
            >
              Open on a street map <ExternalLink size={14} aria-hidden />
            </a>
          </section>
        ) : (
          <>
            <section className="totals">
              <p className="big">{formatArea(summary.changed_area_m2)}</p>
              <p>
                changed, or <b>{formatShare(summary.changed_fraction)}</b> of the area compared. The images are{" "}
                {formatGap(before.acquired_at, after.acquired_at)}.
              </p>
            </section>
            <FamilyBreakdown events={analysis.events} active={family} onToggle={setFamily} />
            <section className="changes">
              <div className="changes-top">
                <h3>{summary.event_count === 0 ? "No change found" : `${visible.length} ${visible.length === 1 ? "change" : "changes"}`}</h3>
                {summary.event_count > 1 ? (
                  <label>
                    Sort by{" "}
                    <select id="change-order" value={order} onChange={(event) => setOrder(event.target.value as typeof order)}>
                      <option value="area">size</option>
                      <option value="confidence">confidence</option>
                    </select>
                  </label>
                ) : null}
              </div>
              {summary.event_count === 0 ? (
                <p>Nothing larger than {formatArea(summary.minimum_change_area_m2)} changed enough to report. That is a result too.</p>
              ) : (
                <ul>
                  {visible.map((event) => (
                    <li key={event.id}>
                      <button type="button" onClick={() => setSelectedId(event.id)}>
                        <i style={{ background: FAMILIES[describeLabel(event.label).family].color }} />
                        <span>{eventName(event)}{eventHint(event) ? <small>{eventHint(event)!.name}</small> : null}</span>
                        <b>{formatArea(event.area_m2)}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {summary.events_returned < summary.event_count ? (
                <p className="note">Showing the largest {summary.events_returned} of {summary.event_count}.</p>
              ) : null}
            </section>
          </>
        )}
      </div>

      <div className="bench-foot">
        <ScoreHistogram summary={summary} />
        <div className="provenance">
          <h3>Where this comes from</h3>
          <table>
            <thead><tr><th scope="col">Image</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
            <tbody>
              <tr><th scope="row">Taken</th><td>{formatDay(before.acquired_at)}</td><td>{formatDay(after.acquired_at)}</td></tr>
              <tr><th scope="row">Satellite</th><td>{before.platform ?? "Sentinel-2"}</td><td>{after.platform ?? "Sentinel-2"}</td></tr>
              <tr><th scope="row">Cloud over the area</th><td>{formatShare(before.area_cloud_fraction)}</td><td>{formatShare(after.area_cloud_fraction)}</td></tr>
            </tbody>
          </table>
          <p className="note">Contains modified Copernicus Sentinel data. One pixel covers 10 by 10 meters.</p>
        </div>
        <div className="exports">
          <h3>Take it with you</h3>
          <button type="button" className="button" onClick={() => saveFile(`argus-${name}.geojson`, JSON.stringify(toGeoJson(analysis)), "application/geo+json")}>
            <Download size={16} aria-hidden /> GeoJSON for maps
          </button>
          <button type="button" className="button" onClick={() => saveFile(`argus-${name}.csv`, toCsv(analysis), "text/csv")}>
            <Download size={16} aria-hidden /> CSV for spreadsheets
          </button>
          <button type="button" className="button" onClick={() => void copyLink()}>
            {copied ? <Check size={16} aria-hidden /> : <Link2 size={16} aria-hidden />} {copied ? "Link copied" : "Copy link"}
          </button>
        </div>
      </div>
    </div>
  );
}
