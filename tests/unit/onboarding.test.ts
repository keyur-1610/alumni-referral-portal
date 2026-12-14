import { beforeEach, describe, expect, it } from "vitest";
import { AuthzError } from "@/server/authz";
import { chooseRole } from "@/server/onboarding";
import { createUser, db, resetDb } from "../support/db";

const COLLEGE = "2203031050123@paruluniversity.ac.in";

describe("chooseRole", () => {
  beforeEach(resetDb);

  it("requires a signed-in user", async () => {
    await expect(chooseRole(null, "STUDENT")).rejects.toBeInstanceOf(AuthzError);
  });

  it("lets a college-email user become a student", async () => {
    const user = await createUser({ email: COLLEGE });
    expect(await chooseRole(user, "STUDENT")).toEqual({ ok: true, data: { role: "STUDENT" } });
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe("STUDENT");
  });

  it("refuses student role for a personal email", async () => {
    const user = await createUser({ email: "asha@gmail.com" });
    const result = await chooseRole(user, "STUDENT");
    expect(result.ok).toBe(false);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBeNull();
  });

  it("lets any email become alumni", async () => {
    const user = await createUser({ email: "asha@gmail.com" });
    expect((await chooseRole(user, "ALUMNI")).ok).toBe(true);
  });

  it("never lets anyone pick ADMIN", async () => {
    const user = await createUser();
    expect((await chooseRole(user, "ADMIN")).ok).toBe(false);
  });

  it("does not let a role be changed", async () => {
    const user = await createUser({ email: COLLEGE });
    await chooseRole(user, "STUDENT");
    expect((await chooseRole({ ...user, role: null }, "ALUMNI")).ok).toBe(false);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe("STUDENT");
  });

  it("only one of two parallel choices wins", async () => {
    const user = await createUser({ email: COLLEGE });
    const results = await Promise.all([chooseRole(user, "STUDENT"), chooseRole(user, "ALUMNI")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
});
