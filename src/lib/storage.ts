import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "@/lib/env";

/**
 * Where uploaded files live. Only a local-disk driver exists today (free, for
 * development and testing). A cloud bucket can be added later behind the same interface.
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

let cached: FileStorage | undefined;

export function getStorage(): FileStorage {
  cached ??= createLocalStorage(path.resolve(getEnv().UPLOAD_DIR));
  return cached;
}
