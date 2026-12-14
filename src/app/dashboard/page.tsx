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
      {user.role === "STUDENT" ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Student account</h2>
            </CardTitle>
            <CardDescription>
              Your account is ready. Profiles, alumni search and bookings are coming next.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}
    </div>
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
