import type { Metadata } from "next";
import Link from "next/link";

import { listCases, readCase } from "@/public-site/cases";
import { formatDay } from "@/public-site/format";
import { REPOSITORY, WORKSPACE_ENABLED } from "@/public-site/links";

export const metadata: Metadata = {
  title: "Method",
  description: "How ARGUS turns two satellite images into a list of changes, and where it can be wrong.",
};

const TRAPS = [
  {
    title: "The satellite changed its numbers",
    text: "Since January 2022, Sentinel-2 files carry an extra 1,000 in every value. Compare 2019 with 2023 without removing it and the whole Earth seems to change. ARGUS reads the version of each file and corrects it.",
  },
  {
    title: "Sun glint looks like change",
    text: "Waves and sunlight change how water looks every day. Pixels that are open water on both dates are left out of the score.",
  },
  {
    title: "Quiet places have noise too",
    text: "Scoring a place only against itself turns tiny differences into findings. ARGUS sets a floor, so an ordinary year stays nearly empty.",
  },
  {
    title: "Clouds and their shadows",
    text: "Each image ships with a map of its clouds. Those pixels are masked on both dates, and the clearest image in your window is chosen.",
  },
];

const LIMITS = [
  "A pixel is 10 meters wide. A house may show up; a car will not.",
  "Fresh concrete, bare soil and dry sand look alike to these sensors.",
  "Seasons are real change. Compare the same months to avoid measuring winter.",
  "The labels follow published index rules. They have not been checked against ground surveys, so treat them as leads.",
];

export default function MethodPage() {
  const study = readCase("giga-texas")!;
  const base = "/showcase/giga-texas";
  const steps = [
    { image: "before", title: "Find", text: `ARGUS searches the public Sentinel-2 archive and picks the clearest image near each date. This one is from ${formatDay(study.before_date)}.` },
    { image: "after-infrared", title: "Read", text: "It reads six bands of light, including infrared, where healthy plants shine and concrete does not. Clouds are removed." },
    { image: "change", title: "Score", text: "Every 10-meter pixel gets a score from its loss or gain of greenness and its shift in color across the bands." },
    { image: "after", title: "Explain", text: `Neighboring pixels become outlined changes, each named from its evidence. Here: ${study.event_count}, by ${formatDay(study.after_date)}.` },
  ];

  return (
    <>
      <section className="band page-top">
        <h1>From two images to a list of changes</h1>
        <p className="lead">The same four steps run for every case and every live analysis. Here they are on a Texas building site.</p>
        <ol className="steps">
          {steps.map((step) => (
            <li key={step.title}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${base}/${step.image}.webp`} alt="" width="500" height="500" />
              <h2>{step.title}</h2>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="band uses">
        <h2>Four ways to fool a change detector</h2>
        <div className="traps">
          {TRAPS.map((trap) => <article key={trap.title}><h3>{trap.title}</h3><p>{trap.text}</p></article>)}
        </div>
      </section>

      <section className="band limits">
        <div>
          <h2>Where it can be wrong</h2>
          <p className="lead">A tool like this should say so before you find out.</p>
        </div>
        <ul>{LIMITS.map((limit) => <li key={limit}>{limit}</li>)}</ul>
      </section>

      <section className="band" id="workspace">
        <h2>The full system</h2>
        <p className="lead">
          This site shows the analysis engine. The repository also holds a multi-user workspace that watches places on a
          schedule and sends an alert when something changes.
        </p>
        <div className="system">
          <article><h3>Watches for you</h3><p>Draw an area, set a schedule, and new images are analyzed as they arrive. Alerts reach your inbox in the app, and email if you set it up.</p></article>
          <article><h3>Built for teams</h3><p>Accounts, sessions and roles, with every run, scene and decision stored so a result can be traced and repeated.</p></article>
          <article><h3>Under the hood</h3><p>FastAPI, PostGIS, Redis and Celery workers with retries and rate limits. The site is Next.js with MapLibre.</p></article>
        </div>
        <p className="actions">
          {WORKSPACE_ENABLED ? <Link href="/monitors" className="button is-primary">Open the workspace</Link> : null}
          <a href={REPOSITORY} target="_blank" rel="noreferrer" className={`button${WORKSPACE_ENABLED ? "" : " is-primary"}`}>Run it from GitHub</a>
          <Link href="/explore" className="button">See all {listCases().length} cases</Link>
        </p>
      </section>
    </>
  );
}
