import { ImageResponse } from "next/og";

export const runtime = "edge";
export const size = {
  width: 32,
  height: 32,
};
export const contentType = "image/png";

export default function Icon() {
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
          gap: "3px",
          backgroundColor: "#090D16",
          borderRadius: "7px",
          border: "1px solid rgba(255, 255, 255, 0.16)",
        }}
      >
        {/* Top Stratum: Pure White */}
        <div
          style={{
            width: "18px",
            height: "4px",
            borderRadius: "2px",
            backgroundColor: "#F8FAFC",
            transform: "translateX(-1.5px)",
          }}
        />
        {/* Middle Stratum: Electric Cyan */}
        <div
          style={{
            width: "18px",
            height: "4px",
            borderRadius: "2px",
            backgroundColor: "#06B6D4",
          }}
        />
        {/* Base Stratum: Amber Gold */}
        <div
          style={{
            width: "18px",
            height: "4px",
            borderRadius: "2px",
            backgroundColor: "#F59E0B",
            transform: "translateX(1.5px)",
          }}
        />
      </div>
    ),
    {
      ...size,
    }
  );
}
