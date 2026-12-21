/**
 * Demo data for local development: `npm run db:seed`.
 * Safe to run repeatedly: it upserts by email and only creates missing requests, profiles,
 * resumes, referral requests and mock interviews. Demo resumes are written to UPLOAD_DIR.
 * Never run against production.
 */
import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { createLocalStorage } from "../src/lib/storage";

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

// Demo profiles, keyed by email. Companies are examples only.
const alumniProfiles: Record<
  string,
  {
    branch: string;
    gradYear: number;
    company: string;
    jobTitle: string;
    location: string;
    skills: string[];
    open: boolean;
    bio: string;
  }
> = {
  "priya.iyer@example.com": {
    branch: "Computer Science and Engineering",
    gradYear: 2022,
    company: "Infosys",
    jobTitle: "Software Engineer",
    location: "Pune",
    skills: ["Java", "Spring Boot", "SQL"],
    open: true,
    bio: "Backend developer. Happy to review resumes for Java roles.",
  },
  "arjun.nair@example.com": {
    branch: "Information Technology",
    gradYear: 2021,
    company: "TCS",
    jobTitle: "Data Analyst",
    location: "Bengaluru",
    skills: ["Python", "SQL", "Power BI"],
    open: true,
    bio: "Work on analytics dashboards. Can refer for analyst and data roles.",
  },
  "sneha.k@example.com": {
    branch: "Electronics and Communication Engineering",
    gradYear: 2023,
    company: "Zoho",
    jobTitle: "Frontend Developer",
    location: "Chennai",
    skills: ["React", "TypeScript", "CSS"],
    open: false,
    bio: "Frontend at a product company. Not taking referrals this quarter.",
  },
  "vikram.rao@example.com": {
    branch: "Mechanical Engineering",
    gradYear: 2024,
    company: "Tata Motors",
    jobTitle: "Design Engineer",
    location: "Pune",
    skills: ["CAD", "SolidWorks"],
    open: true,
    bio: "Pending verification, so hidden from the directory.",
  },
};

const studentProfiles: Record<string, { branch: string; gradYear: number; skills: string[] }> = {
  "2203031050101": {
    branch: "Computer Science and Engineering",
    gradYear: 2026,
    skills: ["Java", "React"],
  },
  "2203031050102": { branch: "Information Technology", gradYear: 2026, skills: ["Python", "SQL"] },
};

// Demo referral requests: [student enrollment, alumnus email, role, status, alumnus note].
const referrals: [
  string,
  string,
  string,
  "PENDING" | "ACCEPTED" | "DECLINED" | "REFERRED",
  string?,
][] = [
  ["2203031050101", "priya.iyer@example.com", "Associate Software Engineer", "PENDING"],
  [
    "2203031050101",
    "arjun.nair@example.com",
    "Data Analyst Trainee",
    "REFERRED",
    "Submitted your referral. Good luck with the test!",
  ],
  [
    "2203031050102",
    "priya.iyer@example.com",
    "Systems Engineer",
    "ACCEPTED",
    "Happy to help. Send me the job ID when it opens.",
  ],
  [
    "2203031050102",
    "arjun.nair@example.com",
    "Business Analyst",
    "DECLINED",
    "Our team is not hiring freshers this quarter.",
  ],
];

// Demo interview times, in IST: [alumnus email, days from today, hour, minutes long].
// Bookings refer to these by index.
const interviewSlots: [string, number, number, 30 | 45 | 60][] = [
  ["priya.iyer@example.com", 1, 10, 45],
  ["priya.iyer@example.com", 2, 18, 45],
  ["priya.iyer@example.com", 4, 11, 60],
  ["priya.iyer@example.com", -1, 17, 45],
  ["arjun.nair@example.com", 3, 17, 30],
  ["arjun.nair@example.com", -3, 16, 45],
];

// Demo bookings of the slots above, by index.
type DemoBooking = {
  slot: number;
  enrollment: string;
  type: "TECHNICAL" | "HR" | "BEHAVIOURAL";
  status: "BOOKED" | "COMPLETED";
  feedback?: { communication: number; problemSolving: number; technical: number; notes: string };
};
const interviews: DemoBooking[] = [
  // Upcoming.
  { slot: 1, enrollment: "2203031050101", type: "TECHNICAL", status: "BOOKED" },
  // Held yesterday; Priya has not left feedback yet.
  { slot: 3, enrollment: "2203031050102", type: "HR", status: "BOOKED" },
  // Held three days ago, with feedback.
  {
    slot: 5,
    enrollment: "2203031050101",
    type: "BEHAVIOURAL",
    status: "COMPLETED",
    feedback: {
      communication: 4,
      problemSolving: 3,
      technical: 4,
      notes:
        "Good examples from your projects. Use the STAR format so each answer ends with the result.",
    },
  },
];

/** `hour`:00 IST, `days` from today's date in IST. */
function istAt(days: number, hour: number): Date {
  const offset = 5.5 * 60 * 60 * 1000;
  const today = new Date(Date.now() + offset);
  return new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + days, hour) - offset,
  );
}

const storage = createLocalStorage(path.resolve(process.env.UPLOAD_DIR || ".uploads"));

/** The student's current resume, creating a tiny demo PDF if they have none. */
async function demoResume(userId: string, name: string) {
  const current = await db.resume.findFirst({
    where: { userId, replacedAt: null, deletedAt: null },
  });
  if (current) return current;
  const id = randomUUID();
  const key = `resumes/${userId}/${id}.pdf`;
  const bytes = new TextEncoder().encode(`%PDF-1.4\n% Demo resume for ${name}\n%%EOF\n`);
  await storage.put(key, bytes);
  return db.resume.create({
    data: {
      id,
      userId,
      fileName: `${name} Resume.pdf`,
      sizeBytes: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      storageKey: key,
    },
  });
}

const keys = (skills: string[]) => skills.map((s) => s.toLowerCase());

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
    const profile = studentProfiles[s.enrollment];
    if (profile) {
      const student = await db.user.findUniqueOrThrow({ where: { email } });
      await db.studentProfile.upsert({
        where: { userId: student.id },
        update: {},
        create: { userId: student.id, ...profile, skillKeys: keys(profile.skills) },
      });
    }
  }

  for (const [i, a] of alumni.entries()) {
    const user = await db.user.upsert({
      where: { email: a.email },
      update: {},
      create: { email: a.email, name: a.name, role: "ALUMNI", emailVerifiedAt: daysAgo(20 - i) },
    });
    const profile = alumniProfiles[a.email];
    if (profile) {
      const { open, ...rest } = profile;
      await db.alumniProfile.upsert({
        where: { userId: user.id },
        update: {},
        create: { userId: user.id, ...rest, skillKeys: keys(rest.skills), openToReferrals: open },
      });
    }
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

  for (const [i, [enrollment, alumnusEmail, roleTitle, status, note]] of referrals.entries()) {
    const student = await db.user.findUniqueOrThrow({
      where: { email: `${enrollment}@paruluniversity.ac.in` },
    });
    const alumnus = await db.user.findUniqueOrThrow({
      where: { email: alumnusEmail },
      include: { alumniProfile: true },
    });
    const existing = await db.referralRequest.count({
      where: { studentId: student.id, alumniId: alumnus.id },
    });
    if (existing > 0 || !alumnus.alumniProfile) continue;
    const resume = await demoResume(student.id, student.name ?? "Student");
    const answered = status !== "PENDING";
    const closed = status === "DECLINED" || status === "REFERRED";
    await db.referralRequest.create({
      data: {
        studentId: student.id,
        alumniId: alumnus.id,
        resumeId: resume.id,
        company: alumnus.alumniProfile.company,
        roleTitle,
        message: `Hi ${alumnus.name}, I am a final-year student and would love a referral for the ${roleTitle} role. My resume is attached.`,
        status,
        responseNote: note ?? null,
        createdAt: daysAgo(8 - i),
        respondedAt: answered ? daysAgo(6 - i) : null,
        closedAt: closed ? daysAgo(5 - i) : null,
      },
    });
  }

  // Mock interviews: only for alumni who have no interview times yet, so reruns add nothing.
  const slotIds: (string | null)[] = [];
  // Per alumnus: whether to seed their times (only if they have none yet).
  const seedTimes = new Map<string, boolean>();
  for (const [email, days, hour, minutes] of interviewSlots) {
    const alumnus = await db.user.findUniqueOrThrow({ where: { email } });
    if (!seedTimes.has(email)) {
      const fresh = (await db.interviewSlot.count({ where: { alumniId: alumnus.id } })) === 0;
      seedTimes.set(email, fresh);
      if (fresh) {
        await db.alumniProfile.update({
          where: { userId: alumnus.id },
          data: { openToInterviews: true },
        });
      }
    }
    if (!seedTimes.get(email)) {
      slotIds.push(null);
      continue;
    }
    const startsAt = istAt(days, hour);
    const slot = await db.interviewSlot.create({
      data: {
        alumniId: alumnus.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + minutes * 60 * 1000),
        meetingUrl: `https://meet.example.com/demo-${slotIds.length + 1}`,
      },
    });
    slotIds.push(slot.id);
  }
  for (const { slot: index, enrollment, type, status, feedback } of interviews) {
    const slotId = slotIds[index];
    if (!slotId) continue;
    const slot = await db.interviewSlot.findUniqueOrThrow({ where: { id: slotId } });
    const student = await db.user.findUniqueOrThrow({
      where: { email: `${enrollment}@paruluniversity.ac.in` },
    });
    await db.mockInterview.create({
      data: {
        slotId,
        studentId: student.id,
        alumniId: slot.alumniId,
        type,
        status,
        focusNote: "I want to practise explaining my final-year project clearly.",
        createdAt: new Date(slot.startsAt.getTime() - 2 * 24 * 60 * 60 * 1000),
        ...(feedback
          ? {
              ratingCommunication: feedback.communication,
              ratingProblemSolving: feedback.problemSolving,
              ratingTechnical: feedback.technical,
              feedbackNotes: feedback.notes,
              markedAt: slot.endsAt,
            }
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
