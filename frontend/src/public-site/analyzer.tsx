"use client";

import { BookmarkCheck, BookmarkPlus, Search, X } from "lucide-react";
import dynamic from "next/dynamic";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import {
  type AnalysisRequest,
  DEFAULT_REQUEST,
  FIRST_MONTH,
  fromQuery,
  monthOf,
  problemWith,
  SIZES,
  toBody,
  toQuery,
  WINDOWS,
} from "./analysis-request";
import { type AnalysisResult, findPlaces, type FoundPlace, requestAnalysis, wakeService } from "./analyze-client";
import { formatArea, formatMonth, formatPoint, formatShare } from "./format";
import { PUBLIC_API } from "./links";
import { readWatchlist, samePlace, type SavedPlace, withPlace, writeWatchlist } from "./watchlist";
import { Workbench } from "./workbench";

const PlacePicker = dynamic(() => import("./place-picker").then((module) => module.PlacePicker), {
  ssr: false,
  loading: () => <div className="picker" />,
});

const STAGES = [
  ["searching", "Finding the clearest images"],
  ["downloading", "Reading six bands of light"],
  ["comparing", "Comparing every pixel"],
  ["outlining", "Outlining the changes"],
  ["interpreting", "Weighing the evidence"],
  ["rendering", "Drawing the result"],
] as const;

export const IDEAS: AnalysisRequest[] = [
  DEFAULT_REQUEST,
  { name: "Lake Oroville, California", longitude: -121.42, latitude: 39.56, sizeKm: 8, from: "2019-07", to: "2021-07", months: 2 },
  { name: "Lytton, British Columbia", longitude: -121.58, latitude: 50.24, sizeKm: 5, from: "2020-07", to: "2021-08", months: 2 },
  { name: "Lusail City, Qatar", longitude: 51.49, latitude: 25.42, sizeKm: 5, from: "2017-11", to: "2023-11", months: 2 },
];

const MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
  new Date(Date.UTC(2020, index, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" }),
);

const WAKING = -1;

type Status =
  | { kind: "idle" }
  | { kind: "running"; stage: number }
  | { kind: "failed"; message: string }
  | { kind: "done"; result: AnalysisResult; request: AnalysisRequest; seconds: number };

export function Analyzer({ builtAt }: { builtAt: string }) {
  // The server and the first paint in the browser must agree on the date.
  const [today, setToday] = useState(() => new Date(builtAt));
  const [request, setRequest] = useState(DEFAULT_REQUEST);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [places, setPlaces] = useState<FoundPlace[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const running = useRef<AbortController | null>(null);
  const searching = useRef<AbortController | null>(null);
  const outcomeRef = useRef<HTMLDivElement | null>(null);

  const change = (patch: Partial<AnalysisRequest>) => setRequest((current) => ({ ...current, ...patch }));

  const run = useCallback(async (next: AnalysisRequest) => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setRequest(next);
    setPlaces(null);
    setStatus({ kind: "running", stage: 0 });
    const slow = setTimeout(() => setStatus({ kind: "running", stage: WAKING }), 1500);
    requestAnimationFrame(() => outcomeRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    const started = performance.now();
    try {
      await wakeService(PUBLIC_API);
      clearTimeout(slow);
      const result = await requestAnalysis(
        PUBLIC_API,
        toBody(next, new Date()),
        (stage) => setStatus({ kind: "running", stage: Math.max(0, STAGES.findIndex(([name]) => name === stage)) }),
        controller.signal,
      );
      if (controller.signal.aborted) {
        return;
      }
      window.history.replaceState(null, "", `?${toQuery(next)}`);
      setStatus({ kind: "done", result, request: next, seconds: (performance.now() - started) / 1000 });
    } catch (error) {
      clearTimeout(slow);
      if (!controller.signal.aborted) {
        setStatus({ kind: "failed", message: error instanceof Error ? error.message : "The analysis failed. Please try again." });
      }
    }
  }, []);

  useEffect(() => {
    // A timer, so that strict mode does not start a shared link twice.
    const timer = setTimeout(() => {
      setToday(new Date());
      setSaved(readWatchlist(window.localStorage));
      const shared = fromQuery(window.location.search);
      if (shared) {
        void run(shared);
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      running.current?.abort();
      searching.current?.abort();
    };
  }, [run]);

  const search = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("place") ?? "").trim();
    if (!query) {
      return;
    }
    searching.current?.abort();
    const controller = new AbortController();
    searching.current = controller;
    setSearchError(null);
    try {
      const found = await findPlaces(query, controller.signal);
      setPlaces(found);
      if (!found.length) {
        setSearchError("No place by that name. Try a larger place nearby, or click the map.");
      }
    } catch {
      if (!controller.signal.aborted) {
        setPlaces(null);
        setSearchError("Place search is not responding. Click the map instead.");
      }
    }
  };

  const updateSaved = (next: SavedPlace[]) => {
    setSaved(next);
    writeWatchlist(window.localStorage, next);
  };

  const problem = problemWith(request, today);
  const isSaved = status.kind === "done" && saved.some((place) => samePlace(place, status.request));

  return (
    <>
      <div className="analyzer">
        <div className="analyzer-form">
          <form onSubmit={(event) => void search(event)} role="search">
            <label htmlFor="place-search">Place</label>
            <div className="search">
              <input id="place-search" name="place" type="search" placeholder="City, lake, address" autoComplete="off" />
              <button type="submit" aria-label="Search"><Search size={18} /></button>
            </div>
          </form>
          {searchError ? <p className="note" role="status">{searchError}</p> : null}
          {places?.length ? (
            <ul className="found">
              {places.map((place, index) => (
                <li key={index}>
                  <button
                    type="button"
                    onClick={() => {
                      change({ name: place.name, longitude: place.longitude, latitude: place.latitude });
                      setPlaces(null);
                    }}
                  >
                    {place.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="chosen"><b>{request.name}</b> {formatPoint([request.longitude, request.latitude])}</p>

          <fieldset>
            <legend>Size</legend>
            <div className="segmented">
              {SIZES.map((size) => (
                <button key={size} type="button" aria-pressed={request.sizeKm === size} onClick={() => change({ sizeKm: size })}>{size} km</button>
              ))}
            </div>
          </fieldset>

          <MonthField id="from" label="Before" value={request.from} today={today} onChange={(from) => change({ from })} />
          <MonthField id="to" label="After" value={request.to} today={today} onChange={(to) => change({ to })} />

          <fieldset>
            <legend>Look for a clear image within</legend>
            <div className="segmented">
              {WINDOWS.map((months) => (
                <button key={months} type="button" aria-pressed={request.months === months} onClick={() => change({ months })}>
                  {months} {months === 1 ? "month" : "months"}
                </button>
              ))}
            </div>
          </fieldset>

          {problem ? <p className="problem" role="alert">{problem}</p> : null}
          <button
            type="button"
            className="button is-primary run"
            disabled={Boolean(problem) || status.kind === "running"}
            onClick={() => void run(request)}
          >
            {status.kind === "running" ? "Analyzing…" : "Analyze this place"}
          </button>
        </div>
        <PlacePicker
          longitude={request.longitude}
          latitude={request.latitude}
          sizeKm={request.sizeKm}
          onPick={(longitude, latitude) => change({ longitude, latitude, name: "Chosen on the map" })}
        />
      </div>

      <div className="ideas">
        <span>Try one:</span>
        {IDEAS.map((idea) => <button key={idea.name} type="button" className="chip" onClick={() => void run(idea)}>{idea.name}</button>)}
      </div>

      <div ref={outcomeRef} className="outcome">
        {status.kind === "running" && status.stage === WAKING ? (
          <p className="waking" role="status">Starting the live server. It sleeps when nobody is here, so this first run takes about a minute longer.</p>
        ) : null}
        {status.kind === "running" ? (
          <ol className="stages" aria-live="polite">
            {STAGES.map(([name, label], index) => (
              <li key={name} className={index < status.stage ? "is-done" : index === status.stage ? "is-now" : undefined}>{label}</li>
            ))}
          </ol>
        ) : null}
        {status.kind === "failed" ? <p className="problem" role="alert">{status.message}</p> : null}
        {status.kind === "done" ? (
          <>
            <div className="outcome-top">
              <div>
                <h2>{status.request.name}</h2>
                <p>
                  {formatMonth(status.result.analysis.before.acquired_at)} to {formatMonth(status.result.analysis.after.acquired_at)}, analyzed
                  live in {status.seconds.toFixed(0)} seconds
                </p>
              </div>
              <button
                type="button"
                className="button"
                onClick={() => {
                  const { request: done, result } = status;
                  updateSaved(
                    isSaved
                      ? saved.filter((place) => !samePlace(place, done))
                      : withPlace(saved, {
                          ...done,
                          changedFraction: result.analysis.summary.changed_fraction,
                          changedArea: result.analysis.summary.changed_area_m2,
                          checkedAt: new Date().toISOString(),
                        }),
                  );
                }}
              >
                {isSaved ? <BookmarkCheck size={17} aria-hidden /> : <BookmarkPlus size={17} aria-hidden />}
                {isSaved ? "On your watchlist" : "Add to watchlist"}
              </button>
            </div>
            <Workbench
              key={status.result.analysis.after.item_id + status.result.analysis.before.item_id + toQuery(status.request)}
              analysis={status.result.analysis}
              images={status.result.images}
              name={status.request.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "place"}
              introduce
            />
          </>
        ) : null}
      </div>

      {saved.length ? (
        <section className="watchlist">
          <h2>Your watchlist</h2>
          <p className="note">Kept in this browser only. &ldquo;Check now&rdquo; compares the same first date with the latest month.</p>
          <ul>
            {saved.map((place) => (
              <li key={`${place.longitude},${place.latitude},${place.sizeKm}`}>
                <button type="button" className="watch-name" onClick={() => void run(place)}>
                  <b>{place.name}</b>
                  <small>{place.sizeKm} km, {formatMonth(`${place.from}-01`)} to {formatMonth(`${place.to}-01`)}</small>
                </button>
                <span><b>{formatShare(place.changedFraction)}</b> <small>{formatArea(place.changedArea)}</small></span>
                <button type="button" className="chip" onClick={() => void run({ ...place, to: latestStart(new Date(), place.months) })}>Check now</button>
                <button type="button" className="quiet" aria-label={`Remove ${place.name}`} onClick={() => updateSaved(saved.filter((item) => item !== place))}>
                  <X size={17} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** Start of the latest window that is `months` long and ends this month. */
function latestStart(today: Date, months: number): string {
  return monthOf(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - months + 1, 1)));
}

function MonthField({ id, label, value, today, onChange }: { id: string; label: string; value: string; today: Date; onChange: (value: string) => void }) {
  const [year, month] = value.split("-");
  const firstYear = Number(FIRST_MONTH.slice(0, 4));
  const years = Array.from({ length: today.getUTCFullYear() - firstYear + 1 }, (_, index) => String(firstYear + index));
  return (
    <fieldset className="month-field">
      <legend>{label}</legend>
      <select id={`${id}-month`} aria-label={`${label}: month`} value={month} onChange={(event) => onChange(`${year}-${event.target.value}`)}>
        {MONTH_NAMES.map((name, index) => <option key={name} value={String(index + 1).padStart(2, "0")}>{name}</option>)}
      </select>
      <select id={`${id}-year`} aria-label={`${label}: year`} value={year} onChange={(event) => onChange(`${event.target.value}-${month}`)}>
        {years.map((option) => <option key={option}>{option}</option>)}
      </select>
    </fieldset>
  );
}
