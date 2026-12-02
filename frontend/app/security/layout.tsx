import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Security Architecture",
  description:
    "Technical deep dive into Quarry's static AST Python sandbox, per-project DuckDB compute isolation, ES256 JWKS verification, and PostgreSQL RLS.",
  alternates: {
    canonical: "/security",
  },
};

export default function SecurityLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
