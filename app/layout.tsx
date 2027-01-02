import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Newsreader } from "next/font/google";
import { chapterIds, nightMix, timeOfDay } from "@/lib/beats";
import { site } from "@/lib/content";
import { codeSeconds, holdPage, toneKey, type HoldOptions } from "@/lib/holdPage";
import { pageColour } from "@/lib/pageTone";
import { nightLuminance, rgbToCss } from "@/lib/palette";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  axes: ["opsz"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
  display: "swap",
});

export function generateMetadata(): Metadata {
  return {
    title: site.title,
    description: site.description,
    applicationName: site.name,
    openGraph: { type: "website", siteName: site.name },
  };
}

const hold: HoldOptions = {
  toneKey,
  codeSeconds,
  nightLuminance,
  chapterTones: Object.fromEntries(chapterIds.map((id, index) => [id, rgbToCss(pageColour(nightMix(timeOfDay(index))))])),
};

/** The inline script comes first and marks <html> before anything is painted, which React would otherwise report. */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${newsreader.variable} bg-page held:bg-opening own-cursor:cursor-dot`} suppressHydrationWarning>
      <body className="text-chart-ink antialiased selection:bg-lamp selection:text-chart-ink night:text-lamp">
        <script dangerouslySetInnerHTML={{ __html: "window.__js=0;(()=>{const r=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=(c)=>r((t)=>{const s=performance.now();c(t);window.__js+=performance.now()-s})})()" }} />
        <script dangerouslySetInnerHTML={{ __html: `(${holdPage.toString()})(${JSON.stringify(hold)})` }} />
        {children}
      </body>
    </html>
  );
}
