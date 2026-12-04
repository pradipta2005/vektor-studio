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

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://vektor-studio-lemon.vercel.app";
const TITLE = "DataFjord — Deep-Dive Lakehouse & AI Analytics Workbench";
const DESCRIPTION =
  "Transform raw CSV, Excel & Parquet files into isolated DuckDB Medallion tables, AST-guarded SQL & Python notebooks, Live Pulse BI boards, and sub-3s AI Co-Pilot.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: TITLE,
    template: "%s · DataFjord",
  },
  description: DESCRIPTION,
  keywords: [
    "DataFjord",
    "Medallion Data Architecture",
    "DuckDB Lakehouse",
    "AI Data Analyst",
    "Automated ETL",
    "SQL & Python Notebook",
    "BI Dashboard",
    "Autonomous Analytics",
  ],
  verification: {
    google: "YCwiJ_abCr0aKKxExYP27PYfUmQjFiKfqR5xZb_7pNs",
  },
  alternates: {
    canonical: "./",
  },
  icons: {
    icon: [
      { url: "/icon", type: "image/png", sizes: "32x32" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-icon", type: "image/png", sizes: "180x180" }],
    shortcut: "/icon.svg",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: siteUrl,
    siteName: "DataFjord",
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
