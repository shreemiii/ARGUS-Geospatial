import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Marcellus } from "next/font/google";

import { Providers } from "@/lib/providers";

import "./globals.css";

const display = Marcellus({ weight: "400", subsets: ["latin", "latin-ext"], variable: "--font-display" });
const text = Hanken_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--font-text" });

const host = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.RENDER_EXTERNAL_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "localhost:3000";
const siteUrl = host.startsWith("http") ? host : `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
const title = "ARGUS: see what changed, anywhere on Earth";
const description =
  "Pick a place and two dates. ARGUS compares real Sentinel-2 satellite images, outlines what changed and shows the evidence.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: title, template: "%s | ARGUS" },
  description,
  openGraph: { title, description, type: "website", siteName: "ARGUS", images: [{ url: "/og.jpg", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title, description, images: ["/og.jpg"] },
};

export const viewport: Viewport = { themeColor: "#061229" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
