import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import { getEnv } from "@/lib/env";

/**
 * Where uploaded files live: local disk (development and tests) or any S3-compatible
 * bucket (Backblaze B2, Cloudflare R2, AWS S3...). Chosen by STORAGE_DRIVER.
 */
export type FileStorage = {
  put(key: string, bytes: Uint8Array): Promise<void>;
  /** Null when the file does not exist. */
  get(key: string): Promise<Uint8Array | null>;
  /** Does nothing when the file does not exist. */
  delete(key: string): Promise<void>;
};

// Keys are built by the app from UUIDs; anything else is a bug, never user input.
const KEY_PATTERN = /^[a-z]+(\/[0-9a-f-]{36})+\.[a-z]+$/;

function assertKey(key: string): void {
  if (!KEY_PATTERN.test(key)) throw new Error(`Invalid storage key: ${key}`);
}

export function createLocalStorage(root: string): FileStorage {
  const resolve = (key: string) => {
    assertKey(key);
    return path.join(root, ...key.split("/"));
  };
  return {
    async put(key, bytes) {
      const file = resolve(key);
      await mkdir(path.dirname(file), { recursive: true });
      // "wx": never overwrite; keys are unique per upload.
      await writeFile(file, bytes, { flag: "wx" });
    },
    async get(key) {
      try {
        return new Uint8Array(await readFile(resolve(key)));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async delete(key) {
      await rm(resolve(key), { force: true });
    },
  };
}

export type S3Config = {
  /** e.g. https://s3.us-west-004.backblazeb2.com */
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

const CONTENT_TYPES: Record<string, string> = { pdf: "application/pdf" };

/**
 * A private S3-compatible bucket, using path-style URLs (endpoint/bucket/key), which B2,
 * R2, AWS S3 and SeaweedFS all accept. Requests are signed with AWS Signature V4.
 */
export function createS3Storage(config: S3Config): FileStorage {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: config.region,
  });
  const base = `${config.endpoint.replace(/\/+$/, "")}/${encodeURIComponent(config.bucket)}`;
  const url = (key: string) => {
    assertKey(key);
    return `${base}/${key}`;
  };
  const fail = async (action: string, key: string, response: Response): Promise<never> => {
    // The body is the provider's XML error; useful in logs, never shown to users.
    const detail = (await response.text().catch(() => "")).slice(0, 500);
    throw new Error(`Storage ${action} failed for ${key}: HTTP ${response.status} ${detail}`);
  };
  return {
    async put(key, bytes) {
      const extension = key.slice(key.lastIndexOf(".") + 1);
      const response = await client.fetch(url(key), {
        method: "PUT",
        // A copy with a plain ArrayBuffer, which fetch accepts as a body.
        body: new Uint8Array(bytes),
        headers: { "Content-Type": CONTENT_TYPES[extension] ?? "application/octet-stream" },
      });
      if (!response.ok) await fail("upload", key, response);
    },
    async get(key) {
      const response = await client.fetch(url(key));
      if (response.status === 404) return null;
      if (!response.ok) await fail("download", key, response);
      return new Uint8Array(await response.arrayBuffer());
    },
    async delete(key) {
      const response = await client.fetch(url(key), { method: "DELETE" });
      // S3 answers 204 whether or not the file existed; some providers answer 404.
      if (!response.ok && response.status !== 404) await fail("delete", key, response);
    },
  };
}

let cached: FileStorage | undefined;

export function getStorage(): FileStorage {
  if (cached) return cached;
  const env = getEnv();
  cached =
    env.STORAGE_DRIVER === "s3"
      ? createS3Storage({
          endpoint: env.S3_ENDPOINT!,
          region: env.S3_REGION,
          bucket: env.S3_BUCKET!,
          accessKeyId: env.S3_ACCESS_KEY_ID!,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
        })
      : createLocalStorage(path.resolve(env.UPLOAD_DIR));
  return cached;
}
