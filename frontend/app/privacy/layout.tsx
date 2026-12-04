import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Data Stewardship & Privacy Charter",
  description:
    "Learn how DataFjord protects tenant datasets with Supabase Row-Level Security, zero foundation-model training commitments, and cascading workspace deletion.",
  alternates: {
    canonical: "/privacy",
  },
};

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
