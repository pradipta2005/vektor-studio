import type { Metadata } from "next";
import React from "react";
import { ProjectProvider } from "@/context/ProjectContext";

export const metadata: Metadata = {
  title: "Lakehouse Workbench",
  description: "Private project-isolated DuckDB lakehouse, Co-Pilot, Notebook, BI, and AutoML workspace.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return <ProjectProvider>{children}</ProjectProvider>;
}
