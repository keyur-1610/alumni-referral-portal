import { createHash, randomUUID } from "node:crypto";
import { db, type DbClient } from "@/lib/db";
import { consumeRateLimit, minutesUntil, RATE_LIMITS } from "@/lib/rate-limit";
import { fail, isUniqueViolation, ok, type Result } from "@/lib/result";
import { type FileStorage, getStorage } from "@/lib/storage";
import { assertRole, type CurrentUser } from "@/server/authz";
import { canAlumnusSeeResume } from "@/server/referral";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export type ResumeDeps = { db: DbClient; storage: FileStorage; now: () => Date };

const defaultDeps = (): ResumeDeps => ({ db, storage: getStorage(), now: () => new Date() });

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

function isPdf(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((byte, i) => bytes[i] === byte);
}

/** Keeps letters, digits, spaces and . _ - ( ); always ends in .pdf. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const stem = base
    .replace(/\.pdf$/i, "")
    .replace(/[^\p{L}\p{N} ._()-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${stem || "resume"}.pdf`;
}

function storageKey(userId: string, resumeId: string): string {
  return `resumes/${userId}/${resumeId}.pdf`;
}

/** A student uploads a PDF resume. It becomes their current one; the old one is kept as replaced. */
export async function uploadResume(
  actor: CurrentUser | null,
  file: unknown,
  deps: ResumeDeps = defaultDeps(),
): Promise<Result<{ id: string }>> {
  const user = assertRole(actor, ["STUDENT"]);
  if (!(file instanceof File) || file.size === 0) {
    return fail("Choose a PDF file to upload.", { resume: "Choose a PDF file" });
  }
  if (file.size > MAX_RESUME_BYTES) {
    return fail("That file is too large.", { resume: "The file must be 5 MB or smaller" });
  }

  const limit = await consumeRateLimit(
    `resume-upload:${user.id}`,
    RATE_LIMITS.resumeUploadByUser,
    deps.db,
  );
  if (!limit.allowed) {
    return fail(`Too many uploads. Try again in ${minutesUntil(limit.retryAfterSeconds)} minutes.`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(bytes)) {
    return fail("That file is not a PDF.", { resume: "Upload your resume as a PDF file" });
  }

  const id = randomUUID();
  const key = storageKey(user.id, id);
  await deps.storage.put(key, bytes);
  try {
    await deps.db.$transaction([
      deps.db.resume.updateMany({
        where: { userId: user.id, replacedAt: null, deletedAt: null },
        data: { replacedAt: deps.now() },
      }),
      deps.db.resume.create({
        data: {
          id,
          userId: user.id,
          fileName: cleanFileName(file.name),
          sizeBytes: bytes.byteLength,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          storageKey: key,
        },
      }),
    ]);
  } catch (error) {
    await deps.storage.delete(key);
    // Two uploads at the same moment: the partial unique index lets only one win.
    if (isUniqueViolation(error)) return fail("Another upload was in progress. Try again.");
    throw error;
  }
  return ok({ id });
}

/** A student deletes their current resume. The file is removed from storage. */
export async function deleteResume(
  actor: CurrentUser | null,
  deps: ResumeDeps = defaultDeps(),
): Promise<Result> {
  const user = assertRole(actor, ["STUDENT"]);
  const current = await deps.db.resume.findFirst({
    where: { userId: user.id, replacedAt: null, deletedAt: null },
    select: { id: true, storageKey: true },
  });
  if (!current) return fail("You have no resume to delete.");
  const updated = await deps.db.resume.updateMany({
    where: { id: current.id, deletedAt: null },
    data: { deletedAt: deps.now() },
  });
  if (updated.count === 1) await deps.storage.delete(current.storageKey);
  return ok();
}

export type ResumeDownload = { fileName: string; bytes: Uint8Array };

/**
 * The file, if `actor` may see it: its owner, an admin, or an alumnus the student sent
 * it to with a referral request they have not withdrawn. Returns null otherwise,
 * so callers answer 404 and never reveal that a resume exists.
 */
export async function getResumeForDownload(
  actor: CurrentUser | null,
  resumeId: string,
  deps: ResumeDeps = defaultDeps(),
): Promise<ResumeDownload | null> {
  if (!actor?.role) return null;
  if (!/^[0-9a-f-]{36}$/i.test(resumeId)) return null;
  const resume = await deps.db.resume.findFirst({
    where: { id: resumeId, deletedAt: null, user: { deletedAt: null } },
    select: { userId: true, fileName: true, storageKey: true },
  });
  if (!resume) return null;
  const allowed =
    resume.userId === actor.id ||
    actor.role === "ADMIN" ||
    (actor.role === "ALUMNI" && (await canAlumnusSeeResume(actor.id, resumeId, deps.db)));
  if (!allowed) return null;
  const bytes = await deps.storage.get(resume.storageKey);
  return bytes ? { fileName: resume.fileName, bytes } : null;
}
