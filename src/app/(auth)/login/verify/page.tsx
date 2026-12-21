import { AlertCircleIcon } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EMAIL_PROVIDER_ID } from "@/auth";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/server/authz";
import { LOGIN_EMAIL_COOKIE } from "../constants";
import { CodeForm } from "./code-form";

export const metadata = { title: "Enter your code" };

const ERROR_MESSAGES: Record<string, string> = {
  Verification:
    "That code is wrong, expired or already used. Each code works once: use the code from the latest email, or request a new one. After 5 wrong tries, wait 10 minutes.",
  AccessDenied: "This account cannot sign in. Contact an admin if you think this is a mistake.",
};

export default async function VerifyLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await getCurrentUser()) redirect("/dashboard");
  const { error } = await searchParams;
  const email = (await cookies()).get(LOGIN_EMAIL_COOKIE)?.value;
  const errorMessage = error
    ? (ERROR_MESSAGES[error] ?? "Sign-in failed. Please try again.")
    : null;

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle className="text-xl">
          <h1>Check your email</h1>
        </CardTitle>
        <CardDescription>
          {email ? (
            <>
              We sent a 6-digit code to <strong className="text-foreground">{email}</strong>. It
              expires in 10 minutes.
            </>
          ) : (
            "Your sign-in has timed out. Request a new code to continue."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {errorMessage ? (
          <Alert variant="destructive" role="alert">
            <AlertCircleIcon />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}
        {email ? (
          <CodeForm action={`/api/auth/callback/${EMAIL_PROVIDER_ID}`} email={email} />
        ) : null}
        <Button asChild variant="link" className="px-0">
          <Link href="/login">
            {email ? "Use a different email or get a new code" : "Request a new code"}
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
