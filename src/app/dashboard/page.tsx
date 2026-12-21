import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { STALE_AFTER_DAYS } from "@/lib/validation/referral";
import { type CurrentUser, guardPage, isApprovedAlumni } from "@/server/authz";
import { countInterviews } from "@/server/interview";
import { countRequests, referralStats } from "@/server/referral";
import { getMyVerification } from "@/server/verification";

export const metadata = { title: "Dashboard" };

const STATUS_TEXT = {
  PENDING_OTP: { label: "Not started", text: "Confirm your college email to continue." },
  PENDING_REVIEW: { label: "Under review", text: "An admin is reviewing your request." },
  APPROVED: { label: "Verified", text: "Your alumni account is verified." },
  REJECTED: {
    label: "Not approved",
    text: "Your last request was not approved. You can try again.",
  },
} as const;

export default async function DashboardPage() {
  const user = await guardPage();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-muted-foreground">Signed in as {user.email}</p>
      </div>
      {user.role === "ADMIN" ? <AdminSummary /> : null}
      {user.role === "ADMIN" ? <AdminReferralSummary user={user} /> : null}
      {user.role === "ALUMNI" ? <AlumniSummary user={user} /> : null}
      {user.role === "STUDENT" ? <StudentSummary user={user} /> : null}
      {user.role === "STUDENT" ? <StudentInterviewSummary user={user} /> : null}
      {user.role === "ALUMNI" ? <AlumniReferralSummary user={user} /> : null}
      {user.role === "ALUMNI" ? <AlumniInterviewSummary user={user} /> : null}
      {user.role === "ALUMNI" ? <AlumniProfileSummary user={user} /> : null}
    </div>
  );
}

async function StudentSummary({ user }: { user: CurrentUser }) {
  const [profile, resume, counts] = await Promise.all([
    db.studentProfile.findUnique({ where: { userId: user.id }, select: { userId: true } }),
    db.resume.findFirst({
      where: { userId: user.id, replacedAt: null, deletedAt: null },
      select: { id: true },
    }),
    countRequests(user),
  ]);
  const open = counts.PENDING + counts.ACCEPTED;
  const ready = Boolean(profile && resume);
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <h2>Your profile</h2>
            <Badge variant={ready ? "default" : "secondary"}>
              {ready ? "Complete" : "Incomplete"}
            </Badge>
          </CardTitle>
          <CardDescription>
            {!profile
              ? "Fill in your profile so alumni know who you are."
              : !resume
                ? "Upload your resume. Alumni need it to refer you."
                : "Your profile and resume are ready."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant={ready ? "outline" : "default"}>
            <Link href="/profile">{ready ? "Edit profile" : "Complete profile"}</Link>
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Referrals</h2>
          </CardTitle>
          <CardDescription>
            {open > 0 || counts.REFERRED > 0
              ? `${open} open ${open === 1 ? "request" : "requests"}, ${counts.REFERRED} referred.`
              : "Search verified alumni by company or skill, then ask them for a referral."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/alumni?open=1">Find alumni</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/referrals">Your requests</Link>
          </Button>
        </CardContent>
      </Card>
    </>
  );
}

async function StudentInterviewSummary({ user }: { user: CurrentUser }) {
  const counts = await countInterviews(user);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Mock interviews</h2>
        </CardTitle>
        <CardDescription>
          {counts.upcoming > 0 || counts.completed > 0
            ? `${counts.upcoming} upcoming, ${counts.completed} completed.`
            : "Practise with a verified alumnus. Book a time from their card in the directory."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href="/interviews">Your interviews</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

async function AlumniInterviewSummary({ user }: { user: CurrentUser }) {
  const [approved, counts] = await Promise.all([isApprovedAlumni(user.id), countInterviews(user)]);
  if (!approved && counts.upcoming + counts.awaitingOutcome === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <h2>Mock interviews</h2>
          {counts.awaitingOutcome > 0 ? (
            <Badge>{counts.awaitingOutcome} need feedback</Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          {counts.awaitingOutcome > 0
            ? `${counts.awaitingOutcome} ${counts.awaitingOutcome === 1 ? "interview is" : "interviews are"} waiting for your feedback.`
            : counts.upcoming > 0
              ? `${counts.upcoming} upcoming ${counts.upcoming === 1 ? "interview" : "interviews"}.`
              : "Add times you are free, and students can book a mock interview with you."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button asChild variant={counts.awaitingOutcome > 0 ? "default" : "outline"}>
          <Link href="/interviews">Booked interviews</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/interviews/slots">Your interview times</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

async function AlumniReferralSummary({ user }: { user: CurrentUser }) {
  const [approved, counts] = await Promise.all([isApprovedAlumni(user.id), countRequests(user)]);
  if (!approved && counts.PENDING + counts.ACCEPTED === 0) return null;
  const waiting = counts.PENDING;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <h2>Referral requests</h2>
          {waiting > 0 ? <Badge>{waiting} new</Badge> : null}
        </CardTitle>
        <CardDescription>
          {waiting > 0
            ? `${waiting} ${waiting === 1 ? "student is" : "students are"} waiting for your answer.`
            : counts.ACCEPTED > 0
              ? `You accepted ${counts.ACCEPTED} ${counts.ACCEPTED === 1 ? "request" : "requests"}. Mark them as referred once you submit them.`
              : "No requests are waiting for you."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant={waiting > 0 ? "default" : "outline"}>
          <Link href="/referrals/inbox">Open requests</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

async function AlumniProfileSummary({ user }: { user: CurrentUser }) {
  const profile = await db.alumniProfile.findUnique({
    where: { userId: user.id },
    select: { company: true, openToReferrals: true },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <h2>Your profile</h2>
          <Badge variant={profile ? "default" : "secondary"}>
            {profile ? "Complete" : "Incomplete"}
          </Badge>
        </CardTitle>
        <CardDescription>
          {profile
            ? profile.openToReferrals
              ? `Students can see you are open to referrals at ${profile.company}.`
              : "You are not open to referrals right now."
            : "Add your company and skills so students can find you in the directory."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant={profile ? "outline" : "default"}>
          <Link href="/profile">{profile ? "Edit profile" : "Complete profile"}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

async function AlumniSummary({ user }: { user: CurrentUser }) {
  const verification = await getMyVerification(user);
  const status = verification ? STATUS_TEXT[verification.status] : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <h2>Alumni verification</h2>
          <Badge variant={verification?.status === "APPROVED" ? "default" : "secondary"}>
            {status?.label ?? "Not started"}
          </Badge>
        </CardTitle>
        <CardDescription>
          {status?.text ?? "Verify your college email to get started."}
        </CardDescription>
      </CardHeader>
      {verification?.status !== "APPROVED" ? (
        <CardContent>
          <Button asChild>
            <Link href="/alumni/verify">
              {verification?.status === "PENDING_REVIEW" ? "View status" : "Verify now"}
            </Link>
          </Button>
        </CardContent>
      ) : null}
    </Card>
  );
}

async function AdminReferralSummary({ user }: { user: CurrentUser }) {
  const stats = await referralStats(user);
  const open = stats.byStatus.PENDING + stats.byStatus.ACCEPTED;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <h2>Referral requests</h2>
          {stats.stale > 0 ? <Badge variant="secondary">{stats.stale} waiting long</Badge> : null}
        </CardTitle>
        <CardDescription>
          {`${open} open ${open === 1 ? "request" : "requests"}, ${stats.sentLastWeek} sent in the last 7 days.`}
          {stats.stale > 0
            ? ` ${stats.stale} ${stats.stale === 1 ? "has" : "have"} waited over ${STALE_AFTER_DAYS} days for a reply.`
            : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant="outline">
          <Link href={stats.stale > 0 ? "/admin/referrals?stale=1" : "/admin/referrals"}>
            View requests
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

async function AdminSummary() {
  const pending = await db.verificationRequest.count({ where: { status: "PENDING_REVIEW" } });
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Alumni approval queue</h2>
        </CardTitle>
        <CardDescription>
          {pending === 0
            ? "No requests are waiting."
            : `${pending} ${pending === 1 ? "request is" : "requests are"} waiting for review.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link href="/admin/verifications">Open queue</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
