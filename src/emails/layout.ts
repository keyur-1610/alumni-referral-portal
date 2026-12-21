import { BRAND } from "@/config/brand";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Minimal, inline-styled wrapper that renders well in most email clients. */
export function emailLayout(title: string, bodyHtml: string): string {
  const { navy, amber, mist, ink } = BRAND.colors;
  return `<!doctype html><html><body style="margin:0;padding:24px;background:${mist};font-family:Arial,sans-serif;color:${ink}">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">
<div style="background:${navy};padding:14px 24px;color:#fff;font-weight:bold;font-size:15px"><span style="color:${amber}">&#9679;</span> ${escapeHtml(BRAND.name)}</div>
<div style="padding:24px">
<h1 style="font-size:20px;margin:0 0 16px;color:${navy}">${escapeHtml(title)}</h1>
${bodyHtml}
<p style="font-size:12px;color:#475569;margin-top:24px">${escapeHtml(BRAND.tagline)}</p>
</div>
</div></body></html>`;
}
