import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "DataFjord — Deep-Dive Lakehouse & AI Analytics Workbench";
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
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          backgroundColor: "#070B14",
          backgroundImage:
            "radial-gradient(circle at 16% 18%, rgba(56, 189, 248, 0.22), transparent 46%), radial-gradient(circle at 86% 82%, rgba(6, 182, 212, 0.16), transparent 44%)",
          color: "#F8FAFC",
          fontFamily: "sans-serif",
          overflow: "hidden",
        }}
      >
        {/* Subtle Topographic Fjord Contour Lines */}
        <svg
          width="1200"
          height="630"
          viewBox="0 0 1200 630"
          fill="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            opacity: 0.22,
          }}
        >
          <path
            d="M-60 440 C 210 380, 390 510, 650 430 C 900 355, 1020 260, 1280 290"
            stroke="rgba(56, 189, 248, 0.32)"
            strokeWidth="1.4"
          />
          <path
            d="M-40 490 C 240 430, 420 555, 690 475 C 940 400, 1060 315, 1280 345"
            stroke="rgba(56, 189, 248, 0.24)"
            strokeWidth="1.2"
          />
          <path
            d="M-20 540 C 270 485, 460 595, 730 520 C 970 450, 1100 375, 1280 405"
            stroke="rgba(6, 182, 212, 0.20)"
            strokeWidth="1"
          />
          <path
            d="M680 -40 C 780 90, 910 140, 1240 110"
            stroke="rgba(245, 158, 11, 0.20)"
            strokeWidth="1.2"
          />
          <path
            d="M750 -40 C 840 65, 960 105, 1250 75"
            stroke="rgba(203, 213, 225, 0.16)"
            strokeWidth="1"
          />
        </svg>

        {/* Top Row: DataFjord Emblem & Wordmark */}
        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <svg width="64" height="64" viewBox="0 0 36 36" fill="none">
              <defs>
                <linearGradient id="og-cyan" x1="7" y1="8" x2="29" y2="14" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="100%" stopColor="#06B6D4" />
                </linearGradient>
                <clipPath id="og-clip">
                  <path d="M8.5 7.5 H19.2 C25.4 7.5 29 11.4 29 18 C29 24.6 25.4 28.5 19.2 28.5 H8.5 Z" />
                </clipPath>
              </defs>
              <rect
                x="1"
                y="1"
                width="34"
                height="34"
                rx="9"
                fill="#090F1D"
                stroke="rgba(56, 189, 248, 0.35)"
                strokeWidth="1"
              />
              <g clipPath="url(#og-clip)">
                <path d="M6.5 8 L30.5 6.8 L30.5 12.8 L6.5 14 Z" fill="url(#og-cyan)" />
                <path d="M6.5 15.8 L30.5 14.6 L30.5 20.6 L6.5 21.8 Z" fill="#CBD5E1" />
                <path d="M6.5 23.6 L30.5 22.4 L30.5 29 L6.5 29 Z" fill="#F59E0B" />
                <path
                  d="M15.4 5.5 L20.4 5.5 L16.2 18.2 L21.4 30.5 L16.2 30.5 L11.8 18.2 Z"
                  fill="#090F1D"
                />
              </g>
            </svg>
            <div style={{ display: "flex", alignItems: "baseline", fontSize: "34px", fontWeight: 700, letterSpacing: "-0.02em" }}>
              <span style={{ color: "#FFFFFF" }}>Data</span>
              <span style={{ color: "#38BDF8" }}>Fjord</span>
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
              fontSize: "14px",
              fontWeight: 600,
              letterSpacing: "0.06em",
            }}
          >
            MEDALLION LAKEHOUSE • SUB-3S AI
          </div>
        </div>

        {/* Center Tagline & Headline */}
        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            maxWidth: "1020px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "22px",
              fontWeight: 600,
              color: "#38BDF8",
              letterSpacing: "0.01em",
            }}
          >
            Deep-Dive Lakehouse &amp; AI Analytics Workbench
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "58px",
              fontWeight: 800,
              lineHeight: 1.07,
              letterSpacing: "-0.03em",
              color: "#FFFFFF",
            }}
          >
            Carve Deep Intelligence Out of Raw Data.
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "22px",
              lineHeight: 1.4,
              color: "#CBD5E1",
            }}
          >
            Audited Bronze → Silver → Gold DuckDB pipelines, AST-guarded SQL &amp; Python notebooks,
            and live Pulse BI boards.
          </div>
        </div>

        {/* Bottom Stack Pills */}
        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "22px",
            borderTop: "1px solid rgba(56, 189, 248, 0.18)",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            {["DuckDB OLAP", "Medallion ETL", "Sub-3s AI Co-Pilot", "Supabase RLS"].map((pill) => (
              <div
                key={pill}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "8px 16px",
                  borderRadius: "10px",
                  backgroundColor: "rgba(15, 23, 42, 0.85)",
                  border: "1px solid rgba(56, 189, 248, 0.25)",
                  fontSize: "16px",
                  fontWeight: 600,
                  color: "#E2E8F0",
                }}
              >
                {pill}
              </div>
            ))}
          </div>

          <span style={{ fontSize: "16px", color: "#94A3B8", fontWeight: 500 }}>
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
