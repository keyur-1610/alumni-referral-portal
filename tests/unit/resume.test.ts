import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createLocalStorage } from "@/lib/storage";
import { AuthzError } from "@/server/authz";
import {
  cleanFileName,
  deleteResume,
  getResumeForDownload,
  MAX_RESUME_BYTES,
  type ResumeDeps,
  uploadResume,
} from "@/server/resume";
import { createUser, db, resetDb } from "../support/db";

const pdf = (name = "My Resume.pdf", body = "%PDF-1.7\n% test\n") =>
  new File([body], name, { type: "application/pdf" });

let root: string;
let deps: ResumeDeps;

beforeEach(async () => {
  await resetDb();
  root = await mkdtemp(path.join(tmpdir(), "resumes-"));
  deps = { db, storage: createLocalStorage(root), now: () => new Date() };
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function filesOnDisk(userId: string): Promise<string[]> {
  return readdir(path.join(root, "resumes", userId)).catch(() => []);
}

describe("uploadResume", () => {
  it("stores a PDF and records it as current", async () => {
    const user = await createUser({ role: "STUDENT" });
    const result = await uploadResume(user, pdf(), deps);
    expect(result.ok).toBe(true);
    const rows = await db.resume.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ fileName: "My Resume.pdf", replacedAt: null, deletedAt: null });
    expect(rows[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await filesOnDisk(user.id)).toHaveLength(1);
  });

  it("keeps the old resume as replaced when a new one is uploaded", async () => {
    const user = await createUser({ role: "STUDENT" });
    await uploadResume(user, pdf("one.pdf"), deps);
    await uploadResume(user, pdf("two.pdf"), deps);
    const rows = await db.resume.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
    });
    expect(rows.map((r) => [r.fileName, r.replacedAt === null])).toEqual([
      ["one.pdf", false],
      ["two.pdf", true],
    ]);
    expect(await filesOnDisk(user.id)).toHaveLength(2);
  });

  it("refuses files that are not PDFs, even if named .pdf", async () => {
    const user = await createUser({ role: "STUDENT" });
    const result = await uploadResume(user, pdf("cv.pdf", "<html>not a pdf</html>"), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldErrors?.resume).toBeDefined();
    expect(await db.resume.count()).toBe(0);
    expect(await filesOnDisk(user.id)).toHaveLength(0);
  });

  it("refuses empty, missing and oversized files", async () => {
    const user = await createUser({ role: "STUDENT" });
    expect((await uploadResume(user, null, deps)).ok).toBe(false);
    expect((await uploadResume(user, "text", deps)).ok).toBe(false);
    expect((await uploadResume(user, pdf("a.pdf", ""), deps)).ok).toBe(false);
    const big = new File([new Uint8Array(MAX_RESUME_BYTES + 1)], "big.pdf");
    expect((await uploadResume(user, big, deps)).ok).toBe(false);
  });

  it("is for students only", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    await expect(uploadResume(alumnus, pdf(), deps)).rejects.toBeInstanceOf(AuthzError);
  });

  it("limits uploads per hour", async () => {
    const user = await createUser({ role: "STUDENT" });
    for (let i = 0; i < 10; i++) expect((await uploadResume(user, pdf(), deps)).ok).toBe(true);
    expect((await uploadResume(user, pdf(), deps)).ok).toBe(false);
  });

  it("leaves exactly one current resume after parallel uploads", async () => {
    const user = await createUser({ role: "STUDENT" });
    await Promise.all([1, 2, 3].map((i) => uploadResume(user, pdf(`${i}.pdf`), deps)));
    expect(await db.resume.count({ where: { userId: user.id, replacedAt: null } })).toBe(1);
    // Every stored file has a row: losers clean up after themselves.
    expect(await filesOnDisk(user.id)).toHaveLength(
      await db.resume.count({ where: { userId: user.id } }),
    );
  });
});

describe("deleteResume", () => {
  it("removes the file and hides the resume", async () => {
    const user = await createUser({ role: "STUDENT" });
    const uploaded = await uploadResume(user, pdf(), deps);
    expect((await deleteResume(user, deps)).ok).toBe(true);
    expect(await filesOnDisk(user.id)).toHaveLength(0);
    if (uploaded.ok) expect(await getResumeForDownload(user, uploaded.data.id, deps)).toBeNull();
    expect((await deleteResume(user, deps)).ok).toBe(false);
  });
});

describe("getResumeForDownload", () => {
  it("serves the owner and admins, and nobody else", async () => {
    const owner = await createUser({ role: "STUDENT" });
    const other = await createUser({ role: "STUDENT" });
    const alumnus = await createUser({ role: "ALUMNI" });
    const admin = await createUser({ role: "ADMIN" });
    const uploaded = await uploadResume(owner, pdf(), deps);
    if (!uploaded.ok) throw new Error("upload failed");
    const id = uploaded.data.id;

    const owned = await getResumeForDownload(owner, id, deps);
    expect(new TextDecoder().decode(owned?.bytes)).toContain("%PDF-");
    expect(await getResumeForDownload(admin, id, deps)).not.toBeNull();
    expect(await getResumeForDownload(other, id, deps)).toBeNull();
    expect(await getResumeForDownload(alumnus, id, deps)).toBeNull();
    expect(await getResumeForDownload(null, id, deps)).toBeNull();
    expect(await getResumeForDownload(owner, "../../etc/passwd", deps)).toBeNull();
  });
});

describe("cleanFileName", () => {
  it("strips paths and odd characters and keeps .pdf", () => {
    expect(cleanFileName("C:\\Users\\me\\CV (final).PDF")).toBe("CV (final).pdf");
    expect(cleanFileName('../../"evil"<script>.pdf')).toBe("evilscript.pdf");
    expect(cleanFileName("résumé.pdf")).toBe("résumé.pdf");
    expect(cleanFileName("???.pdf")).toBe("resume.pdf");
  });
});

describe("local storage", () => {
  it("refuses keys that could escape its folder", async () => {
    const storage = createLocalStorage(root);
    await expect(storage.put("../escape.pdf", new Uint8Array([1]))).rejects.toThrow();
    await expect(storage.get("resumes/../../x.pdf")).rejects.toThrow();
  });
});
