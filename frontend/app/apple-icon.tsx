import { ImageResponse } from "next/og";

export const runtime = "edge";
export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "16px",
          backgroundColor: "#090D16",
          backgroundImage:
            "radial-gradient(circle at 28% 24%, rgba(6, 182, 212, 0.22), transparent 55%), radial-gradient(circle at 75% 80%, rgba(245, 158, 11, 0.16), transparent 55%)",
          borderRadius: "40px",
          border: "2px solid rgba(255, 255, 255, 0.14)",
        }}
      >
        {/* Top Stratum: Pure White */}
        <div
          style={{
            width: "102px",
            height: "22px",
            borderRadius: "8px",
            backgroundColor: "#F8FAFC",
            transform: "translateX(-8px)",
          }}
        />
        {/* Middle Stratum: Electric Cyan */}
        <div
          style={{
            width: "102px",
            height: "22px",
            borderRadius: "8px",
            backgroundColor: "#06B6D4",
          }}
        />
        {/* Base Stratum: Amber Gold */}
        <div
          style={{
            width: "102px",
            height: "22px",
            borderRadius: "8px",
            backgroundColor: "#F59E0B",
            transform: "translateX(8px)",
          }}
        />
      </div>
    ),
    {
      ...size,
    }
  );
}
