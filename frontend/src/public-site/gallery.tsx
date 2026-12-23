"use client";

import { useState } from "react";

import { CaseCard } from "./case-card";
import type { CaseSummary } from "./types";

export function CaseGallery({ cases }: { cases: CaseSummary[] }) {
  const [theme, setTheme] = useState<string | null>(null);
  const themes = [...new Set(cases.map((study) => study.theme))];
  const shown = cases.filter((study) => !theme || study.theme === theme);
  return (
    <>
      <div className="segmented filters" role="group" aria-label="Kind of case">
        <button type="button" aria-pressed={theme === null} onClick={() => setTheme(null)}>All</button>
        {themes.map((name) => (
          <button key={name} type="button" aria-pressed={theme === name} onClick={() => setTheme(name)}>{name}</button>
        ))}
      </div>
      <div className="case-grid is-wide">{shown.map((study) => <CaseCard key={study.id} study={study} />)}</div>
    </>
  );
}
