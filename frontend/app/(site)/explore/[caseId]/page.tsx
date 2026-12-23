import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CaseCard } from "@/public-site/case-card";
import { caseImages, listCases, readCase } from "@/public-site/cases";
import { TimeLapse } from "@/public-site/time-lapse";
import { Workbench } from "@/public-site/workbench";

type Props = { params: Promise<{ caseId: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return listCases().map((study) => ({ caseId: study.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const study = readCase((await params).caseId);
  if (!study) {
    return {};
  }
  return {
    title: study.title,
    description: study.headline,
    openGraph: { title: `${study.title} | ARGUS`, description: study.headline, images: ["/og.jpg"] },
  };
}

export default async function CasePage({ params }: Props) {
  const study = readCase((await params).caseId);
  if (!study) {
    notFound();
  }
  const cases = listCases();
  const position = cases.findIndex((item) => item.id === study.id);
  const others = [1, 2, 3].map((offset) => cases[(position + offset) % cases.length]);

  return (
    <>
      <section className="band page-top case-head">
        <div>
          <p className="crumb"><Link href="/explore">All cases</Link> / {study.place}</p>
          <h1>{study.title}</h1>
          <p className="lead">{study.headline}</p>
        </div>
        <p className="case-context">
          {study.context}{" "}
          {study.source ? <a href={study.source.url} target="_blank" rel="noreferrer">Source: {study.source.label}</a> : null}
        </p>
      </section>
      <section className="band bench-band">
        <Workbench analysis={study.analysis} images={caseImages(study)} name={study.id} introduce />
      </section>
      {study.frames.length > 2 ? (
        <section className="band lapse-band">
          <h2>Watch it unfold</h2>
          <TimeLapse base={`/showcase/${study.id}`} frames={study.frames} theme={study.theme} />
        </section>
      ) : null}
      <section className="band">
        <h2>More cases</h2>
        <div className="case-grid is-three">{others.map((item) => <CaseCard key={item.id} study={item} />)}</div>
      </section>
    </>
  );
}
