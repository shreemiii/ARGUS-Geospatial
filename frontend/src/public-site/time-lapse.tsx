"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";

import { FrameChart, type SeriesName } from "./charts";
import { formatDay, formatMonth } from "./format";
import type { Frame } from "./types";

export function TimeLapse({ base, frames, theme }: { base: string; frames: Frame[]; theme: string }) {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [series, setSeries] = useState<SeriesName>(theme === "Water" ? "water" : "ndvi");

  useEffect(() => {
    if (!playing) {
      return;
    }
    const timer = setInterval(() => setCurrent((value) => (value + 1) % frames.length), 1100);
    return () => clearInterval(timer);
  }, [playing, frames.length]);

  const pick = (index: number) => {
    setPlaying(false);
    setCurrent(index);
  };

  return (
    <div className="lapse">
      <div className="lapse-stage">
        {frames.map((frame, index) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={frame.image}
            src={`${base}/${frame.image}`}
            alt={index === current ? `Satellite image from ${formatDay(frame.acquired_at)}` : ""}
            aria-hidden={index !== current}
            style={{ opacity: index <= current ? 1 : 0 }}
          />
        ))}
        <p className="lapse-date" aria-live={playing ? "off" : "polite"}>{formatDay(frames[current].acquired_at)}</p>
        <button type="button" className="lapse-play" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "Pause" : "Play the time-lapse"}>
          {playing ? <Pause size={22} /> : <Play size={22} />}
        </button>
      </div>
      <div className="lapse-panel">
        <div className="lapse-dates" role="group" aria-label="Dates">
          {frames.map((frame, index) => (
            <button key={frame.image} type="button" aria-pressed={index === current} onClick={() => pick(index)}>
              {formatMonth(frame.acquired_at)}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Measure">
          <button type="button" aria-pressed={series === "ndvi"} onClick={() => setSeries("ndvi")}>Greenness</button>
          <button type="button" aria-pressed={series === "water"} onClick={() => setSeries("water")}>Open water</button>
        </div>
        <FrameChart frames={frames} series={series} current={current} onPick={pick} />
        <p className="note">
          Averages over the cloud-free part of each image. Seasons and rain move these numbers too, so one point is not a trend.
        </p>
      </div>
    </div>
  );
}
