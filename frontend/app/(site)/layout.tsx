import "./site.css";

import { SiteShell } from "@/public-site/shell";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <SiteShell>{children}</SiteShell>;
}
