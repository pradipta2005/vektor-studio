import type { Metadata } from "next";
import localFont from "next/font/local";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { CookieBanner } from "@/components/CookieBanner";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-jakarta",
  weight: "100 900",
});

const geistBody = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-inter",
  weight: "100 900",
});

const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-mono",
  weight: "100 900",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://quarry.data";
const TITLE = "Quarry — Precision Data Lakehouse & Autonomous Analytics Workbench";
const DESCRIPTION =
  "Ingest multi-format datasets into isolated DuckDB Medallion workspaces, query via AST-guarded SQL & Python Co-Pilot, build Live Pulse BI boards, and train AutoML pipelines.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: TITLE,
    template: "%s | Quarry",
  },
  description: DESCRIPTION,
  keywords: [
    "Quarry",
    "DuckDB Lakehouse",
    "Medallion Architecture",
    "Autonomous Analytics",
    "AI Co-Pilot",
    "Self-Service BI",
    "AutoML Workbench",
  ],
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "Quarry",
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="scroll-smooth">
      <body
        className={`${geistSans.variable} ${geistBody.variable} ${geistMono.variable} bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans antialiased selection:bg-[var(--accent-primary)]/25 selection:text-[var(--text-primary)]`}
      >
        <ThemeProvider>
          {children}
          <CookieBanner />
        </ThemeProvider>
      </body>
    </html>
  );
}
