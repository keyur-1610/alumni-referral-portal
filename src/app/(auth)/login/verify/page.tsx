import { AlertCircleIcon } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EMAIL_PROVIDER_ID } from "@/auth";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getCurrentUser } from "@/server/authz";
import { LOGIN_EMAIL_COOKIE } from "../constants";

export const metadata = { title: "Enter your code" };

const ERROR_MESSAGES: Record<string, string> = {
  Verification:
    "That code is wrong or has expired. Use the code from the latest email. After 5 wrong tries, wait 10 minutes and request a new code.",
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
          // Plain GET form to Auth.js's callback: works without JavaScript.
          <form
            action={`/api/auth/callback/${EMAIL_PROVIDER_ID}`}
            method="get"
            className="space-y-4"
          >
            <input type="hidden" name="email" value={email} />
            <input type="hidden" name="callbackUrl" value="/dashboard" />
            <div className="space-y-2">
              <Label htmlFor="token">6-digit code</Label>
              <Input
                id="token"
                name="token"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                autoFocus
                aria-describedby="token-hint"
                className="text-center text-lg tracking-[0.5em]"
              />
              <p id="token-hint" className="text-muted-foreground text-sm">
                Check your spam folder if you do not see it.
              </p>
            </div>
            <Button type="submit" className="w-full">
              Sign in
            </Button>
          </form>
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
