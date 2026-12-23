import type { Metadata } from "next";

import { Analyzer } from "@/public-site/analyzer";

export const metadata: Metadata = {
  title: "Analyze a place",
  description: "Choose any place and two dates. ARGUS fetches real satellite images and shows what changed.",
};

export default function AnalyzePage() {
  return (
    <section className="band page-top">
      <h1>Analyze a place</h1>
      <p className="lead">Search or click the map, choose two dates and run it. No account needed.</p>
      <Analyzer builtAt={new Date().toISOString()} />
    </section>
  );
}
