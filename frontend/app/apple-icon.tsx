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
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#070B14",
          borderRadius: "42px",
        }}
      >
        <svg width="180" height="180" viewBox="0 0 36 36" fill="none">
          <defs>
            <linearGradient id="df-apple-cyan" x1="7" y1="8" x2="29" y2="14" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#06B6D4" />
            </linearGradient>
            <clipPath id="df-apple-clip">
              <path d="M8.5 7.5 H19.2 C25.4 7.5 29 11.4 29 18 C29 24.6 25.4 28.5 19.2 28.5 H8.5 Z" />
            </clipPath>
          </defs>
          <rect
            x="1"
            y="1"
            width="34"
            height="34"
            rx="9"
            fill="#070B14"
            stroke="rgba(56, 189, 248, 0.30)"
            strokeWidth="1"
          />
          <g clipPath="url(#df-apple-clip)">
            <path d="M6.5 8 L30.5 6.8 L30.5 12.8 L6.5 14 Z" fill="url(#df-apple-cyan)" />
            <path d="M6.5 15.8 L30.5 14.6 L30.5 20.6 L6.5 21.8 Z" fill="#CBD5E1" />
            <path d="M6.5 23.6 L30.5 22.4 L30.5 29 L6.5 29 Z" fill="#F59E0B" />
            <path
              d="M15.4 5.5 L20.4 5.5 L16.2 18.2 L21.4 30.5 L16.2 30.5 L11.8 18.2 Z"
              fill="#070B14"
            />
          </g>
          <path
            d="M20.2 6.8 L16.3 18.2 L21.1 29.2"
            stroke="rgba(56, 189, 248, 0.38)"
            strokeWidth="0.65"
            strokeLinecap="round"
          />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
