import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "The Medallion Blueprint: Architecture & Field Guide",
  description:
    "Explore DataFjord's interactive DuckDB Medallion workflow, AST-guarded SQL & Python Co-Pilot, Live Pulse BI slicer filtering, and AutoML training.",
  alternates: {
    canonical: "/guide",
  },
};

export default function GuideLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
