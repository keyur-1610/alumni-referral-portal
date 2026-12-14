import { createHash } from "node:crypto";
import type { Adapter } from "next-auth/adapters";
import { beforeEach, describe, expect, it } from "vitest";
import { createAuthAdapter } from "@/server/auth/adapter";
import { createUser, db, resetDb } from "../support/db";

type FullAdapter = Required<Adapter>;
const adapter = createAuthAdapter(db, ["admin@example.com"]) as FullAdapter;
const hashed = (code: string) => createHash("sha256").update(code).digest("hex");
const inTenMinutes = () => new Date(Date.now() + 10 * 60 * 1000);

describe("auth adapter: users and sessions", () => {
  beforeEach(resetDb);

  it("makes ADMIN_EMAILS admins and leaves everyone else without a role", async () => {
    const admin = await adapter.createUser({
      id: "ignored",
      email: "Admin@Example.com",
      emailVerified: new Date(),
      role: null,
    });
    const other = await adapter.createUser({
      id: "ignored",
      email: "x@example.com",
      emailVerified: null,
      role: null,
    });
    expect(admin).toMatchObject({ email: "admin@example.com", role: "ADMIN" });
    expect(other.role).toBeNull();
  });

  it("returns no session for a soft-deleted user", async () => {
    const user = await createUser({ role: "STUDENT" });
    await adapter.createSession({ sessionToken: "tok", userId: user.id, expires: inTenMinutes() });
    expect(await adapter.getSessionAndUser("tok")).not.toBeNull();

    await db.user.update({ where: { id: user.id }, data: { deletedAt: new Date() } });
    expect(await adapter.getSessionAndUser("tok")).toBeNull();
  });

  it("deleting a session signs the user out", async () => {
    const user = await createUser();
    await adapter.createSession({ sessionToken: "tok", userId: user.id, expires: inTenMinutes() });
    await adapter.deleteSession("tok");
    expect(await adapter.getSessionAndUser("tok")).toBeNull();
  });
});

describe("auth adapter: login codes", () => {
  beforeEach(resetDb);

  async function issue(identifier: string, code: string) {
    await adapter.createVerificationToken({
      identifier,
      token: hashed(code),
      expires: inTenMinutes(),
    });
  }

  it("accepts the right code exactly once", async () => {
    await issue("a@example.com", "111111");
    const first = await adapter.useVerificationToken({
      identifier: "a@example.com",
      token: hashed("111111"),
    });
    const second = await adapter.useVerificationToken({
      identifier: "a@example.com",
      token: hashed("111111"),
    });
    expect(first?.identifier).toBe("a@example.com");
    expect(second).toBeNull();
  });

  it("only the newest code works", async () => {
    await issue("a@example.com", "111111");
    await issue("a@example.com", "222222");
    expect(
      await adapter.useVerificationToken({ identifier: "a@example.com", token: hashed("111111") }),
    ).toBeNull();
    expect(
      await adapter.useVerificationToken({ identifier: "a@example.com", token: hashed("222222") }),
    ).not.toBeNull();
  });

  it("rejects a code issued for another address", async () => {
    await issue("a@example.com", "111111");
    expect(
      await adapter.useVerificationToken({ identifier: "b@example.com", token: hashed("111111") }),
    ).toBeNull();
  });

  it("refuses lookups without an address", async () => {
    await issue("a@example.com", "111111");
    // Auth.js passes the raw query param, which can be missing.
    expect(
      await adapter.useVerificationToken({
        identifier: undefined as unknown as string,
        token: hashed("111111"),
      }),
    ).toBeNull();
  });

  it("locks the address after 5 attempts, even for the right code", async () => {
    await issue("a@example.com", "111111");
    for (let i = 0; i < 5; i++) {
      expect(
        await adapter.useVerificationToken({
          identifier: "a@example.com",
          token: hashed(`00000${i}`),
        }),
      ).toBeNull();
    }
    expect(
      await adapter.useVerificationToken({ identifier: "a@example.com", token: hashed("111111") }),
    ).toBeNull();
    expect(await db.verificationToken.count()).toBe(0);
  });

  it("does not let parallel guesses exceed 5 attempts", async () => {
    await issue("a@example.com", "111111");
    const guesses = Array.from({ length: 50 }, (_, i) =>
      adapter.useVerificationToken({
        identifier: "a@example.com",
        token: hashed(String(100000 + i)),
      }),
    );
    await Promise.all(guesses);
    const counter = await db.rateLimit.findUnique({
      where: { key: "login-code-attempts:a@example.com" },
    });
    expect(counter?.count).toBe(50); // every attempt counted...
    // ...so the right code is now refused.
    expect(
      await adapter.useVerificationToken({ identifier: "a@example.com", token: hashed("111111") }),
    ).toBeNull();
  });

  it("only one of two parallel uses of the same code succeeds", async () => {
    await issue("a@example.com", "111111");
    const results = await Promise.all([
      adapter.useVerificationToken({ identifier: "a@example.com", token: hashed("111111") }),
      adapter.useVerificationToken({ identifier: "a@example.com", token: hashed("111111") }),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });
});
