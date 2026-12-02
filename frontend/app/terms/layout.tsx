import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Platform Terms & Service Covenant",
  description:
    "Review Quarry platform terms covering sandboxed AST execution boundaries, customer data ownership, and analytical service standards.",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
