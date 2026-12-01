import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["500", "600", "700", "800"],
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  weight: ["400", "500", "600"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Vektor Studio — Autonomous Data & Intelligence Workbench",
  description:
    "Medallion DuckDB Lakehouse, LangGraph SQL & Python Co-Pilot, Interactive Compute Canvas, Self-Service BI, and AutoML Foundry.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark scroll-smooth">
      <body
        className={`${jakarta.variable} ${inter.variable} ${jetbrainsMono.variable} bg-[#06080F] text-[#F8FAFC] font-sans antialiased selection:bg-[#38BDF8]/30 selection:text-white`}
      >
        {children}
      </body>
    </html>
  );
}
