import Link from "next/link";

import { CaseCard } from "@/public-site/case-card";
import { caseImages, listCases, readCase } from "@/public-site/cases";
import { formatArea, formatDay, formatShare } from "@/public-site/format";
import { Globe } from "@/public-site/globe";
import { Viewer } from "@/public-site/viewer";

const USES = [
  {
    who: "Insurers and relief teams",
    what: "Size a burn scar or flood path from the first clear image, before anyone can drive in.",
    example: "derna",
  },
  { who: "Cities and planners", what: "Find ground that was cleared or built on, then check it against the permits on file.", example: "charlotte-airport" },
  { who: "Water managers", what: "Measure how far a shoreline has moved between two summers.", example: "lake-mead" },
  { who: "Forest protection", what: "List new clearings by size and send a ranger to the largest one first.", example: "apui" },
];

export default function HomePage() {
  const cases = listCases();
  const feature = readCase("kakhovka")!;
  const images = caseImages(feature);
  const control = cases.find((study) => study.theme === "Control");
  const pins = cases.map(({ id, title, center }) => ({ id, title, center }));

  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <h1>See what changed, anywhere on Earth</h1>
          <p>
            Pick a place and two dates. ARGUS compares real satellite images, outlines every change it finds and shows you
            the evidence behind it.
          </p>
          <div className="hero-actions">
            <Link href="/analyze" className="button is-primary">Analyze a place</Link>
            <Link href="/explore" className="button">Explore {cases.length} real cases</Link>
          </div>
        </div>
        <Globe pins={pins} />
      </section>

      <section className="feature">
        <Viewer
          before={{ url: images.before, corners: feature.analysis.corners.before }}
          after={{ url: images.after, corners: feature.analysis.corners.after }}
          beforeLabel={formatDay(feature.analysis.before.acquired_at)}
          afterLabel={formatDay(feature.analysis.after.acquired_at)}
          description={`${feature.title}. ${feature.headline}`}
          aspect={1.9}
          controls={false}
          introduce
        />
        <div className="feature-text">
          <h2>{feature.title}</h2>
          <p>{feature.context}</p>
          <p className="feature-figure">
            <b>{formatArea(feature.changed_area_m2)}</b> changed in this view, {formatShare(feature.changed_fraction)} of it.
          </p>
          <Link href={`/explore/${feature.id}`} className="button">Open the evidence</Link>
        </div>
      </section>

      <section className="band">
        <h2>Real places, real images</h2>
        <p className="lead">Fires, floods, droughts and building sites. Every picture below is split between two dates.</p>
        <div className="case-grid">
          {cases.filter((study) => study.id !== feature.id && study.theme !== "Control").map((study) => <CaseCard key={study.id} study={study} />)}
        </div>
      </section>

      <section className="band uses">
        <h2>What people could do with it</h2>
        <div className="uses-grid">
          {USES.map((use) => (
            <Link key={use.who} href={`/explore/${use.example}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/showcase/${use.example}/card.webp`} alt="" width="480" height="480" loading="lazy" />
              <h3>{use.who}</h3>
              <p>{use.what}</p>
            </Link>
          ))}
        </div>
      </section>

      {control ? (
        <section className="band honest">
          <div>
            <h2>It also knows when nothing happened</h2>
            <p>
              A detector that always finds something is useless. So ARGUS runs on an ordinary Phoenix neighborhood with the
              same settings as every other case.
            </p>
            <Link href={`/explore/${control.id}`} className="button">See the quiet year</Link>
          </div>
          <dl>
            <div><dt>Phoenix, one ordinary year</dt><dd>{formatShare(control.changed_fraction)}</dd></div>
            {[...cases].filter((study) => ["lahaina", "palisades"].includes(study.id)).map((study) => (
              <div key={study.id}><dt>{study.title}</dt><dd>{formatShare(study.changed_fraction)}</dd></div>
            ))}
          </dl>
        </section>
      ) : null}
    </>
  );
}
