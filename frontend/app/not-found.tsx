import Link from "next/link";

import "./(site)/site.css";
import { SiteShell } from "@/public-site/shell";

export default function NotFound() {
  return (
    <SiteShell>
      <section className="band page-top">
        <h1>Nothing here from orbit</h1>
        <p className="lead">This page does not exist, or it belongs to the workspace, which this site leaves out.</p>
        <p className="lead"><Link href="/explore" className="button is-primary">Explore real cases</Link></p>
      </section>
    </SiteShell>
  );
}
