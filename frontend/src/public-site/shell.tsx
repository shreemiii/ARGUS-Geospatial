"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type PropsWithChildren, useEffect } from "react";

import { wakeService } from "./analyze-client";
import { PUBLIC_API, REPOSITORY, WORKSPACE_ENABLED } from "./links";

const LINKS = [
  { href: "/explore", label: "Explore" },
  { href: "/analyze", label: "Analyze" },
  { href: "/method", label: "Method" },
  ...(WORKSPACE_ENABLED ? [{ href: "/monitors", label: "Workspace" }] : []),
];

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 48 32" aria-hidden>
      <path d="M2 16C11 4 37 4 46 16C37 28 11 28 2 16Z" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="24" cy="16" r="7.6" fill="var(--gold)" />
      <path d="M16.6 14.5C20 18.6 28 18.6 31.4 14.5M24 8.4V23.6" fill="none" stroke="var(--navy-950)" strokeWidth="1.5" />
    </svg>
  );
}

export function SiteShell({ children }: PropsWithChildren) {
  const pathname = usePathname();
  useEffect(() => {
    if (PUBLIC_API.startsWith("http")) {
      wakeService(PUBLIC_API).catch(() => undefined);
    }
  }, []);
  return (
    <div className="site">
      <a className="skip" href="#content">Skip to content</a>
      <header className="site-header">
        <Link href="/" className="brand" aria-label="ARGUS home"><Mark /> ARGUS</Link>
        <nav aria-label="Main">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} aria-current={pathname.startsWith(link.href) ? "page" : undefined}>{link.label}</Link>
          ))}
          <a href={REPOSITORY} target="_blank" rel="noreferrer" className="nav-code">GitHub</a>
        </nav>
      </header>
      <main id="content">{children}</main>
      <footer className="site-footer">
        <div>
          <p className="brand"><Mark /> ARGUS</p>
          <p>Named after the giant of Greek myth who had a hundred eyes and never closed them all.</p>
        </div>
        <nav aria-label="Footer">
          {LINKS.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
          <a href={REPOSITORY} target="_blank" rel="noreferrer">Source code</a>
        </nav>
        <p className="credits">
          Contains modified Copernicus Sentinel data, 2017 to 2026, served by the Microsoft Planetary Computer. Globe: NASA
          Blue Marble. Map: Sentinel-2 cloudless by EOX and OpenStreetMap contributors.
        </p>
      </footer>
    </div>
  );
}
