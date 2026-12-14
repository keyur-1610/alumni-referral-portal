import { beforeEach, describe, expect, it } from "vitest";
import { directoryFilterSchema, studentProfileSchema } from "@/lib/validation/profile";
import { AuthzError } from "@/server/authz";
import { saveAlumniProfile, saveStudentProfile, searchAlumni } from "@/server/profile";
import { createUser, db, resetDb } from "../support/db";

const NOW = new Date("2026-06-01T00:00:00Z");
const deps = { db, now: () => NOW };

const STUDENT_INPUT = {
  name: "Aarav Shah",
  branch: "Computer Science and Engineering",
  gradYear: "2027",
  skills: "React, SQL, react , ",
  bio: "",
  linkedinUrl: "linkedin.com/in/aarav",
  githubUrl: "https://github.com/aarav",
};

const ALUMNI_INPUT = {
  name: "Priya Iyer",
  branch: "Information Technology",
  gradYear: "2022",
  company: "Infosys",
  jobTitle: "Software Engineer",
  location: "Pune",
  skills: "Java, Spring Boot",
  openToReferrals: "on",
};

async function approvedAlumnus(overrides: Record<string, string> = {}, email?: string) {
  const user = await createUser({ role: "ALUMNI", email });
  await db.verificationRequest.create({
    data: {
      userId: user.id,
      collegeEmail: `${String(Math.random()).slice(2, 15).padEnd(13, "1")}@paruluniversity.ac.in`,
      status: "APPROVED",
    },
  });
  expect((await saveAlumniProfile(user, { ...ALUMNI_INPUT, ...overrides }, deps)).ok).toBe(true);
  return user;
}

describe("profile validation", () => {
  const schema = studentProfileSchema(2026);

  it("cleans skills and links", () => {
    const parsed = schema.parse(STUDENT_INPUT);
    expect(parsed.skills).toEqual(["React", "SQL"]);
    expect(parsed.linkedinUrl).toBe("https://linkedin.com/in/aarav");
    expect(parsed.bio).toBeUndefined();
    expect(parsed.gradYear).toBe(2027);
  });

  it("rejects links to other sites and plain http", () => {
    for (const linkedinUrl of [
      "https://evil.com/linkedin.com",
      "http://linkedin.com/in/x",
      "https://notlinkedin.com/x",
    ]) {
      expect(schema.safeParse({ ...STUDENT_INPUT, linkedinUrl }).success).toBe(false);
    }
  });

  it("rejects an unknown branch, an out-of-range year and too many skills", () => {
    expect(schema.safeParse({ ...STUDENT_INPUT, branch: "Astrology" }).success).toBe(false);
    expect(schema.safeParse({ ...STUDENT_INPUT, gradYear: "2040" }).success).toBe(false);
    const skills = Array.from({ length: 16 }, (_, i) => `skill${i}`).join(",");
    expect(schema.safeParse({ ...STUDENT_INPUT, skills }).success).toBe(false);
  });

  it("falls back to defaults for bad directory filters", () => {
    expect(directoryFilterSchema.parse({ page: "-3", open: "yes" })).toMatchObject({
      page: 1,
      open: false,
    });
  });
});

describe("saving profiles", () => {
  beforeEach(resetDb);

  it("saves a student profile and name", async () => {
    const user = await createUser({ role: "STUDENT" });
    expect(await saveStudentProfile(user, STUDENT_INPUT, deps)).toEqual({
      ok: true,
      data: undefined,
    });
    const saved = await db.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { studentProfile: true },
    });
    expect(saved.name).toBe("Aarav Shah");
    expect(saved.studentProfile).toMatchObject({ gradYear: 2027, skillKeys: ["react", "sql"] });
  });

  it("returns an error per field", async () => {
    const user = await createUser({ role: "STUDENT" });
    const result = await saveStudentProfile(user, { ...STUDENT_INPUT, name: "", branch: "" }, deps);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(["branch", "name"]);
  });

  it("only lets each role save its own kind of profile", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    const student = await createUser({ role: "STUDENT" });
    await expect(saveStudentProfile(alumnus, STUDENT_INPUT, deps)).rejects.toBeInstanceOf(
      AuthzError,
    );
    await expect(saveAlumniProfile(student, ALUMNI_INPUT, deps)).rejects.toBeInstanceOf(AuthzError);
    await expect(saveStudentProfile(null, STUDENT_INPUT, deps)).rejects.toBeInstanceOf(AuthzError);
  });

  it("treats a missing checkbox as not open to referrals", async () => {
    const user = await createUser({ role: "ALUMNI" });
    const withoutCheckbox: Record<string, string> = { ...ALUMNI_INPUT };
    delete withoutCheckbox.openToReferrals;
    await saveAlumniProfile(user, withoutCheckbox, deps);
    const profile = await db.alumniProfile.findUniqueOrThrow({ where: { userId: user.id } });
    expect(profile.openToReferrals).toBe(false);
  });
});

describe("alumni directory", () => {
  beforeEach(resetDb);

  it("lists only approved alumni with a profile", async () => {
    const student = await createUser({ role: "STUDENT" });
    const approved = await approvedAlumnus();
    const pending = await createUser({ role: "ALUMNI" });
    await db.verificationRequest.create({
      data: {
        userId: pending.id,
        collegeEmail: "2003031050044@paruluniversity.ac.in",
        status: "PENDING_REVIEW",
      },
    });
    await saveAlumniProfile(pending, ALUMNI_INPUT, deps);
    await createUser({ role: "ALUMNI" }); // approved-less and profile-less

    const result = await searchAlumni(student, { page: 1, open: false });
    expect(result.entries.map((e) => e.userId)).toEqual([approved.id]);
    expect(result.entries[0]?.name).toBe("Priya Iyer");
  });

  it("filters by company (partial, any case) and skill (whole, any case)", async () => {
    const student = await createUser({ role: "STUDENT" });
    const infosys = await approvedAlumnus({ company: "Infosys Ltd", skills: "Java, SQL" });
    const tcs = await approvedAlumnus({
      company: "TCS",
      skills: "Python, SQL",
      openToReferrals: "",
    });

    const ids = async (filter: Partial<{ company: string; skill: string; open: boolean }>) =>
      (await searchAlumni(student, { page: 1, open: false, ...filter })).entries
        .map((e) => e.userId)
        .sort();

    expect(await ids({ company: "infosys" })).toEqual([infosys.id]);
    expect(await ids({ skill: "sql" })).toEqual([infosys.id, tcs.id].sort());
    expect(await ids({ skill: "SQ" })).toEqual([]);
    expect(await ids({ company: "tcs", skill: "python" })).toEqual([tcs.id]);
    expect(await ids({ skill: "SQL", open: true })).toEqual([infosys.id]);
  });

  it("hides alumni whose account was deleted", async () => {
    const student = await createUser({ role: "STUDENT" });
    const alumnus = await approvedAlumnus();
    await db.user.update({ where: { id: alumnus.id }, data: { deletedAt: new Date() } });
    expect((await searchAlumni(student, { page: 1, open: false })).total).toBe(0);
  });

  it("is closed to alumni and signed-out users", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    await expect(searchAlumni(alumnus, { page: 1, open: false })).rejects.toBeInstanceOf(
      AuthzError,
    );
    await expect(searchAlumni(null, { page: 1, open: false })).rejects.toBeInstanceOf(AuthzError);
  });

  it("clamps a page past the end to the last page", async () => {
    const admin = await createUser({ role: "ADMIN" });
    await approvedAlumnus();
    expect((await searchAlumni(admin, { page: 9, open: false })).page).toBe(1);
  });
});
