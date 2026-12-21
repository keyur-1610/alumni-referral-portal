import type { Prisma } from "@/generated/prisma/client";
import { db, type DbClient } from "@/lib/db";
import { fail, fieldErrorsFrom, ok, type Result } from "@/lib/result";
import {
  alumniProfileSchema,
  DIRECTORY_PAGE_SIZE,
  type DirectoryFilter,
  skillKey,
  studentProfileSchema,
} from "@/lib/validation/profile";
import { assertRole, type CurrentUser } from "@/server/authz";

export type ProfileDeps = { db: DbClient; now: () => Date };

const defaultDeps = (): ProfileDeps => ({ db, now: () => new Date() });

const FIX_FIELDS = "Please fix the highlighted fields.";

/** The signed-in user's name, profile and current resume, for the profile page. */
export async function getMyProfile(actor: CurrentUser | null, client: DbClient = db) {
  const user = assertRole(actor, ["STUDENT", "ALUMNI"]);
  return client.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      name: true,
      email: true,
      studentProfile: true,
      alumniProfile: true,
      resumes: {
        where: { replacedAt: null, deletedAt: null },
        select: { id: true, fileName: true, sizeBytes: true, createdAt: true },
        take: 1,
      },
    },
  });
}

export async function saveStudentProfile(
  actor: CurrentUser | null,
  raw: Record<string, unknown>,
  deps: ProfileDeps = defaultDeps(),
): Promise<Result> {
  const user = assertRole(actor, ["STUDENT"]);
  const parsed = studentProfileSchema(deps.now().getFullYear()).safeParse(raw);
  if (!parsed.success) return fail(FIX_FIELDS, fieldErrorsFrom(parsed.error.issues));
  const { name, ...profile } = parsed.data;
  const data = {
    branch: profile.branch,
    gradYear: profile.gradYear,
    skills: profile.skills,
    skillKeys: profile.skills.map(skillKey),
    bio: profile.bio ?? null,
    linkedinUrl: profile.linkedinUrl ?? null,
    githubUrl: profile.githubUrl ?? null,
  };
  await deps.db.$transaction([
    deps.db.user.update({ where: { id: user.id }, data: { name } }),
    deps.db.studentProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    }),
  ]);
  return ok();
}

export async function saveAlumniProfile(
  actor: CurrentUser | null,
  raw: Record<string, unknown>,
  deps: ProfileDeps = defaultDeps(),
): Promise<Result> {
  const user = assertRole(actor, ["ALUMNI"]);
  const parsed = alumniProfileSchema(deps.now().getFullYear()).safeParse(raw);
  if (!parsed.success) return fail(FIX_FIELDS, fieldErrorsFrom(parsed.error.issues));
  const { name, ...profile } = parsed.data;
  const data = {
    branch: profile.branch,
    gradYear: profile.gradYear,
    company: profile.company,
    jobTitle: profile.jobTitle,
    location: profile.location ?? null,
    skills: profile.skills,
    skillKeys: profile.skills.map(skillKey),
    bio: profile.bio ?? null,
    linkedinUrl: profile.linkedinUrl ?? null,
    openToReferrals: profile.openToReferrals,
    openToInterviews: profile.openToInterviews,
  };
  await deps.db.$transaction([
    deps.db.user.update({ where: { id: user.id }, data: { name } }),
    deps.db.alumniProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    }),
  ]);
  return ok();
}

export type DirectoryEntry = {
  userId: string;
  name: string | null;
  branch: string;
  gradYear: number;
  company: string;
  jobTitle: string;
  location: string | null;
  skills: string[];
  bio: string | null;
  linkedinUrl: string | null;
  openToReferrals: boolean;
  openToInterviews: boolean;
};

export type DirectoryPage = {
  entries: DirectoryEntry[];
  total: number;
  page: number;
  pageCount: number;
};

/**
 * Approved alumni with a profile, filtered by company (part of the name, any case)
 * and skill (whole skill, any case). Open to students and admins.
 */
export async function searchAlumni(
  actor: CurrentUser | null,
  filter: DirectoryFilter,
  client: DbClient = db,
): Promise<DirectoryPage> {
  assertRole(actor, ["STUDENT", "ADMIN"]);
  const where: Prisma.AlumniProfileWhereInput = {
    user: {
      role: "ALUMNI",
      deletedAt: null,
      verificationRequests: { some: { status: "APPROVED" } },
    },
    ...(filter.company ? { company: { contains: filter.company, mode: "insensitive" } } : {}),
    ...(filter.skill ? { skillKeys: { has: skillKey(filter.skill) } } : {}),
    ...(filter.open ? { openToReferrals: true } : {}),
  };
  const total = await client.alumniProfile.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / DIRECTORY_PAGE_SIZE));
  const page = Math.min(filter.page, pageCount);
  const rows = await client.alumniProfile.findMany({
    where,
    orderBy: [{ openToReferrals: "desc" }, { updatedAt: "desc" }, { userId: "asc" }],
    skip: (page - 1) * DIRECTORY_PAGE_SIZE,
    take: DIRECTORY_PAGE_SIZE,
    select: {
      userId: true,
      branch: true,
      gradYear: true,
      company: true,
      jobTitle: true,
      location: true,
      skills: true,
      bio: true,
      linkedinUrl: true,
      openToReferrals: true,
      openToInterviews: true,
      user: { select: { name: true } },
    },
  });
  return {
    entries: rows.map(({ user, ...row }) => ({ ...row, name: user.name })),
    total,
    page,
    pageCount,
  };
}
