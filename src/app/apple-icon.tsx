import { ImageResponse } from "next/og";
import { BRAND } from "@/config/brand";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon. iOS rounds the corners itself, so the tile is square. */
export default function AppleIcon() {
  const { navy, amber } = BRAND.colors;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: navy,
      }}
    >
      <svg width="132" height="132" viewBox="0 0 64 64">
        <path
          d="M14 50 C14 28 28 14 50 14"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle cx="14" cy="50" r="7" fill={amber} />
        <circle cx="50" cy="14" r="7" fill="#FFFFFF" />
      </svg>
    </div>,
    size,
  );
}
