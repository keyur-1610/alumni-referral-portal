import { ImageResponse } from "next/og";
import { BRAND } from "@/config/brand";

export const alt = `${BRAND.name}: ${BRAND.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The preview shown when a link to the portal is shared. */
export default function OpengraphImage() {
  const { navy, amber } = BRAND.colors;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        background: navy,
        color: "#FFFFFF",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
        <svg width="112" height="112" viewBox="0 0 64 64">
          <rect width="64" height="64" rx="14" fill="#FFFFFF" />
          <path
            d="M18 46 C18 30 30 18 46 18"
            fill="none"
            stroke={navy}
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle cx="18" cy="46" r="7" fill={amber} />
          <circle cx="46" cy="18" r="7" fill={navy} />
        </svg>
        <div style={{ fontSize: 60, fontWeight: 700 }}>{BRAND.name}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ fontSize: 44, lineHeight: 1.2, maxWidth: 900 }}>{BRAND.tagline}</div>
        <div style={{ width: 120, height: 10, borderRadius: 5, background: amber }} />
      </div>
    </div>,
    size,
  );
}
