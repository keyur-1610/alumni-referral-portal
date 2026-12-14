import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { type CurrentUser, guardPage } from "@/server/authz";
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
      {user.role === "ALUMNI" ? <AlumniSummary user={user} /> : null}
      {user.role === "STUDENT" ? <StudentSummary user={user} /> : null}
      {user.role === "ALUMNI" ? <AlumniProfileSummary user={user} /> : null}
    </div>
  );
}

async function StudentSummary({ user }: { user: CurrentUser }) {
  const [profile, resume] = await Promise.all([
    db.studentProfile.findUnique({ where: { userId: user.id }, select: { userId: true } }),
    db.resume.findFirst({
      where: { userId: user.id, replacedAt: null, deletedAt: null },
      select: { id: true },
    }),
  ]);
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
            <h2>Find alumni</h2>
          </CardTitle>
          <CardDescription>
            Search verified alumni by company or skill. Referral requests are coming next.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/alumni">Browse alumni</Link>
          </Button>
        </CardContent>
      </Card>
    </>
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
