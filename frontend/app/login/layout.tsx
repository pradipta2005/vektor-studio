import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Enter the Workbench",
  description: "Sign in to access your isolated DataFjord data lakehouse workspaces.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
