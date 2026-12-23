import { readFileSync } from "node:fs";
import path from "node:path";

import type { CaseStudy, CaseSummary } from "./types";

// Written by backend/scripts/build_showcase.py. Read while the site is built, never in the browser.
const DIRECTORY = path.join(process.cwd(), "public", "showcase");

export function listCases(): CaseSummary[] {
  return JSON.parse(readFileSync(path.join(DIRECTORY, "index.json"), "utf-8")) as CaseSummary[];
}

export function readCase(id: string): CaseStudy | null {
  const summary = listCases().find((item) => item.id === id);
  if (!summary) {
    return null;
  }
  const details = JSON.parse(readFileSync(path.join(DIRECTORY, id, "case.json"), "utf-8")) as Omit<CaseStudy, keyof CaseSummary>;
  return { ...summary, ...details };
}

export function caseImages(study: CaseStudy): Record<string, string> {
  return Object.fromEntries(study.layers.map((name) => [name, `/showcase/${study.id}/${name}.webp`]));
}
