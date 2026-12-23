import type { Metadata } from "next";

import { listCases } from "@/public-site/cases";
import { CaseGallery } from "@/public-site/gallery";

export const metadata: Metadata = {
  title: "Explore real cases",
  description: "Fires, floods, droughts and building sites, measured from Sentinel-2 satellite images.",
};

export default function ExplorePage() {
  return (
    <section className="band page-top">
      <h1>Explore real cases</h1>
      <p className="lead">Each one was measured by ARGUS from two satellite images, with the same settings for all.</p>
      <CaseGallery cases={listCases()} />
    </section>
  );
}
