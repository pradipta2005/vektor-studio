"use client";

import React from "react";
import { ProjectProvider } from "@/context/ProjectContext";

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return <ProjectProvider>{children}</ProjectProvider>;
}
