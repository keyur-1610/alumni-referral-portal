/**
 * Demo data for local development: `npm run db:seed`.
 * Safe to run repeatedly: it upserts by email and only creates missing requests.
 * Never run against production.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to seed a production database.");
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const adminEmails = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

const students = [
  { name: "Aarav Shah", enrollment: "2203031050101" },
  { name: "Diya Patel", enrollment: "2203031050102" },
  { name: "Rohan Mehta", enrollment: "2203031050103" },
  { name: "Isha Desai", enrollment: "2303031050204" },
  { name: "Kabir Joshi", enrollment: "2303031050205" },
];

type AlumniSeed = {
  name: string;
  email: string;
  enrollment: string;
  status: "APPROVED" | "PENDING_REVIEW" | "REJECTED";
  note?: string;
};

const alumni: AlumniSeed[] = [
  {
    name: "Priya Iyer",
    email: "priya.iyer@example.com",
    enrollment: "1803031050011",
    status: "APPROVED",
  },
  {
    name: "Arjun Nair",
    email: "arjun.nair@example.com",
    enrollment: "1703031050022",
    status: "APPROVED",
  },
  {
    name: "Sneha Kulkarni",
    email: "sneha.k@example.com",
    enrollment: "1903031050033",
    status: "APPROVED",
  },
  {
    name: "Vikram Rao",
    email: "vikram.rao@example.com",
    enrollment: "2003031050044",
    status: "PENDING_REVIEW",
  },
  {
    name: "Neha Trivedi",
    email: "neha.trivedi@example.com",
    enrollment: "2003031050055",
    status: "PENDING_REVIEW",
  },
  {
    name: "Rahul Verma",
    email: "rahul.verma@example.com",
    enrollment: "2103031050066",
    status: "REJECTED",
    note: "Enrollment number is from a batch that has not graduated yet.",
  },
];

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

async function main() {
  if (adminEmails.length === 0) {
    console.warn("ADMIN_EMAILS is empty: no admin user will be created.");
  }
  const admins = [];
  for (const email of adminEmails) {
    admins.push(
      await db.user.upsert({
        where: { email },
        update: { role: "ADMIN" },
        create: { email, name: "Portal Admin", role: "ADMIN", emailVerifiedAt: new Date() },
      }),
    );
  }
  const reviewer = admins[0];

  for (const s of students) {
    const email = `${s.enrollment}@paruluniversity.ac.in`;
    await db.user.upsert({
      where: { email },
      update: {},
      create: { email, name: s.name, role: "STUDENT", emailVerifiedAt: daysAgo(10) },
    });
  }

  for (const [i, a] of alumni.entries()) {
    const user = await db.user.upsert({
      where: { email: a.email },
      update: {},
      create: { email: a.email, name: a.name, role: "ALUMNI", emailVerifiedAt: daysAgo(20 - i) },
    });
    const existing = await db.verificationRequest.count({ where: { userId: user.id } });
    if (existing > 0) continue;
    const reviewed = a.status !== "PENDING_REVIEW";
    await db.verificationRequest.create({
      data: {
        userId: user.id,
        collegeEmail: `${a.enrollment}@paruluniversity.ac.in`,
        status: a.status,
        createdAt: daysAgo(15 - i),
        ...(reviewed && reviewer
          ? { reviewedById: reviewer.id, reviewedAt: daysAgo(14 - i), reviewNote: a.note ?? null }
          : {}),
      },
    });
  }

  const counts = await db.user.groupBy({ by: ["role"], _count: true });
  console.info("Seeded users by role:", Object.fromEntries(counts.map((c) => [c.role, c._count])));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
