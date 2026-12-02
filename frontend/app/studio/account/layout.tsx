import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Operator Profile & Workspace Keys",
  description: "Manage operator profile details, avatar, theme preference, and workspace compute identity.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function StudioAccountLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
