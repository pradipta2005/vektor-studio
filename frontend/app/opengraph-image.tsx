import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Quarry — Autonomous Data Lakehouse & AI Analytics Workbench";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          backgroundColor: "#05070E",
          backgroundImage:
            "radial-gradient(circle at 18% 20%, rgba(56, 189, 248, 0.22), transparent 45%), radial-gradient(circle at 86% 80%, rgba(129, 140, 248, 0.20), transparent 45%)",
          color: "#F8FAFC",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top Row: Quarry 3-Tier Medallion Strata Emblem & Wordmark */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "68px",
                height: "68px",
                borderRadius: "16px",
                backgroundColor: "#0B101D",
                border: "1px solid rgba(255, 255, 255, 0.14)",
              }}
            >
              <svg width="46" height="46" viewBox="0 0 64 64" fill="none">
                {/* Bronze Base Stratum */}
                <polygon
                  points="32,38 56,48 32,58 8,48"
                  fill="rgba(245, 158, 11, 0.22)"
                  stroke="#F59E0B"
                  strokeWidth="2.5"
                />
                {/* Silver Middle Stratum */}
                <polygon
                  points="32,23 56,33 32,43 8,33"
                  fill="rgba(56, 189, 248, 0.24)"
                  stroke="#38BDF8"
                  strokeWidth="2.5"
                />
                {/* Gold Crown Stratum */}
                <polygon
                  points="32,8 56,18 32,28 8,18"
                  fill="rgba(129, 140, 248, 0.28)"
                  stroke="#818CF8"
                  strokeWidth="2.5"
                />
              </svg>
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  fontSize: "28px",
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: "#FFFFFF",
                }}
              >
                Quarry
              </span>
              <span
                style={{
                  fontSize: "15px",
                  color: "#94A3B8",
                  letterSpacing: "0.02em",
                }}
              >
                Autonomous Data Lakehouse
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 18px",
              borderRadius: "9999px",
              backgroundColor: "rgba(56, 189, 248, 0.12)",
              border: "1px solid rgba(56, 189, 248, 0.35)",
              color: "#38BDF8",
              fontSize: "15px",
              fontWeight: 600,
            }}
          >
            Bronze • Silver • Gold
          </div>
        </div>

        {/* Main Center Headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "1000px" }}>
          <div
            style={{
              display: "flex",
              fontSize: "58px",
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#FFFFFF",
            }}
          >
            Raw Files In. Audited SQL, Python &amp; Live Boards Out.
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "23px",
              lineHeight: 1.4,
              color: "#CBD5E1",
            }}
          >
            Project-isolated DuckDB workspaces, AST-guarded execution sandboxes, self-service BI,
            and zero-hallucination analytics.
          </div>
        </div>

        {/* Bottom Tech Badges Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "24px",
            borderTop: "1px solid rgba(255, 255, 255, 0.12)",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            {["DuckDB", "Supabase", "OpenRouter", "Next.js"].map((badge) => (
              <div
                key={badge}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "8px 18px",
                  borderRadius: "10px",
                  backgroundColor: "#0B101D",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  fontSize: "17px",
                  fontWeight: 600,
                  color: "#E2E8F0",
                }}
              >
                {badge}
              </div>
            ))}
          </div>

          <span style={{ fontSize: "16px", color: "#64748B", fontWeight: 500 }}>
            vektor-studio-lemon.vercel.app
          </span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
