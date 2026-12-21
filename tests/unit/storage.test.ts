import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { envSchema } from "@/lib/env";
import { createLocalStorage, createS3Storage, type FileStorage } from "@/lib/storage";
import { ensureBucket, TEST_S3 } from "../support/s3";

let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "storage-"));
  await ensureBucket();
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const drivers: [string, () => FileStorage][] = [
  ["local disk", () => createLocalStorage(root)],
  ["S3 bucket", () => createS3Storage(TEST_S3)],
];

const newKey = () => `resumes/${randomUUID()}/${randomUUID()}.pdf`;
const PDF = new TextEncoder().encode("%PDF-1.4\n% storage test\n%%EOF\n");

describe.each(drivers)("%s", (_name, make) => {
  it("stores, reads and deletes a file", async () => {
    const storage = make();
    const key = newKey();
    await storage.put(key, PDF);
    expect(await storage.get(key)).toEqual(PDF);
    await storage.delete(key);
    expect(await storage.get(key)).toBeNull();
  });

  it("returns null for a missing file and ignores deleting one", async () => {
    const storage = make();
    const key = newKey();
    expect(await storage.get(key)).toBeNull();
    await expect(storage.delete(key)).resolves.toBeUndefined();
  });

  it.each([
    "../etc/passwd",
    "resumes/abc.pdf",
    "resumes/../x.pdf",
    "Resumes/" + randomUUID() + ".pdf",
  ])("refuses the key %j", async (key) => {
    await expect(make().put(key, PDF)).rejects.toThrow("Invalid storage key");
    await expect(make().get(key)).rejects.toThrow("Invalid storage key");
  });
});

describe("S3 bucket errors", () => {
  it("reports a wrong secret instead of treating the file as missing", async () => {
    const storage = createS3Storage({ ...TEST_S3, secretAccessKey: "wrong-secret" });
    await expect(storage.get(newKey())).rejects.toThrow(/Storage download failed .*HTTP 403/);
    await expect(storage.put(newKey(), PDF)).rejects.toThrow(/Storage upload failed .*HTTP 403/);
  });
});

describe("storage settings", () => {
  const base = {
    DATABASE_URL: "postgresql://x",
    AUTH_SECRET: "a".repeat(32),
    APP_URL: "http://localhost:3000",
    EMAIL_TRANSPORT: "resend",
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "Test <test@example.com>",
  };
  const bucket = {
    STORAGE_DRIVER: "s3",
    S3_ENDPOINT: "https://s3.us-west-004.backblazeb2.com",
    S3_BUCKET: "portal-resumes",
    S3_ACCESS_KEY_ID: "key",
    S3_SECRET_ACCESS_KEY: "secret",
  };
  const problems = (env: Record<string, string>) => {
    const result = envSchema.safeParse(env);
    return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
  };

  it("defaults to local disk outside production", () => {
    expect(envSchema.parse(base)).toMatchObject({ STORAGE_DRIVER: "local", S3_REGION: "auto" });
  });

  it("needs every bucket setting for s3; empty values count as missing", () => {
    expect(problems({ ...base, ...bucket })).toEqual([]);
    expect(problems({ ...base, STORAGE_DRIVER: "s3", S3_BUCKET: "" }).sort()).toEqual([
      "S3_ACCESS_KEY_ID",
      "S3_BUCKET",
      "S3_ENDPOINT",
      "S3_SECRET_ACCESS_KEY",
    ]);
  });

  it("refuses local disk in production unless explicitly allowed", () => {
    const production = { ...base, NODE_ENV: "production" };
    expect(problems(production)).toEqual(["STORAGE_DRIVER"]);
    expect(problems({ ...production, ALLOW_LOCAL_STORAGE_IN_PRODUCTION: "true" })).toEqual([]);
    expect(problems({ ...production, ...bucket })).toEqual([]);
  });
});
