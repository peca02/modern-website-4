import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Newsreader } from "next/font/google";
import { site } from "@/lib/content";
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
  };
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${newsreader.variable} bg-page`}>
      <body className="bg-page text-chart-ink antialiased selection:bg-lamp selection:text-chart-ink night:text-lamp">
        {children}
      </body>
    </html>
  );
}
