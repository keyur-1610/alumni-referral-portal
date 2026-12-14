import { AlertCircleIcon, CheckCircle2Icon, ClockIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { guardPage } from "@/server/authz";
import { getMyVerification } from "@/server/verification";
import { CollegeCodeForm, CollegeEmailForm } from "./forms";

export const metadata = { title: "Alumni verification" };

export default async function AlumniVerifyPage() {
  const user = await guardPage("ALUMNI");
  const verification = await getMyVerification(user);

  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle className="text-xl">
          <h1>Alumni verification</h1>
        </CardTitle>
        <CardDescription>
          Step 1: confirm your college email. Step 2: an admin approves your account.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {verification?.status === "APPROVED" ? (
          <Alert>
            <CheckCircle2Icon />
            <AlertTitle>You are verified</AlertTitle>
            <AlertDescription>
              Your college email {verification.collegeEmail} is confirmed and an admin approved your
              account.
            </AlertDescription>
          </Alert>
        ) : verification?.status === "PENDING_REVIEW" ? (
          <Alert>
            <ClockIcon />
            <AlertTitle>Waiting for admin approval</AlertTitle>
            <AlertDescription>
              {verification.collegeEmail} is confirmed. We will email you when an admin reviews your
              request.
            </AlertDescription>
          </Alert>
        ) : verification?.status === "PENDING_OTP" ? (
          <>
            <p>
              We sent a code to <strong>{verification.collegeEmail}</strong>. Enter it below.
            </p>
            <CollegeCodeForm />
            <Separator />
            <p className="text-muted-foreground text-sm">Wrong email or no code?</p>
            <CollegeEmailForm defaultEmail={verification.collegeEmail} resend />
          </>
        ) : (
          <>
            {verification?.status === "REJECTED" ? (
              <Alert variant="destructive">
                <AlertCircleIcon />
                <AlertTitle>Your last request was not approved</AlertTitle>
                <AlertDescription>
                  {verification.reviewNote ? `Reason: ${verification.reviewNote}` : null} You can
                  submit a new request.
                </AlertDescription>
              </Alert>
            ) : null}
            <CollegeEmailForm />
          </>
        )}
      </CardContent>
    </Card>
  );
}
