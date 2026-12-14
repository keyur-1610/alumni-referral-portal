import { getCurrentUser } from "@/server/authz";
import { getResumeForDownload } from "@/server/resume";

/** Streams a resume to its owner or an admin. Everyone else gets 404. */
export async function GET(_request: Request, ctx: RouteContext<"/resumes/[id]">) {
  const { id } = await ctx.params;
  const file = await getResumeForDownload(await getCurrentUser(), id);
  if (!file) return new Response("Not found", { status: 404 });
  const asciiName = file.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(Buffer.from(file.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(file.bytes.byteLength),
      // Always download, never render inline on our origin.
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
