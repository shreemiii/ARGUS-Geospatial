import Link from "next/link";

import { formatArea, formatMonth } from "./format";
import type { CaseSummary } from "./types";

export function CaseCard({ study, large = false }: { study: CaseSummary; large?: boolean }) {
  const base = `/showcase/${study.id}`;
  return (
    <Link href={`/explore/${study.id}`} className={`case-card${large ? " is-large" : ""}`}>
      <div className="case-picture">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${base}/${large ? "after" : "card"}.webp`} alt="" loading="lazy" width="480" height="480" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${base}/${large ? "before" : "card-before"}.webp`} alt="" loading="lazy" width="480" height="480" className="case-before" />
        <span className="case-line" aria-hidden />
        <span className="case-date case-date-before">{formatMonth(study.before_date)}</span>
        <span className="case-date case-date-after">{formatMonth(study.after_date)}</span>
      </div>
      <div className="case-text">
        <h3>{study.title}</h3>
        <p>{study.place}</p>
        <p className="case-figure"><b>{formatArea(study.changed_area_m2)}</b> changed</p>
      </div>
    </Link>
  );
}
