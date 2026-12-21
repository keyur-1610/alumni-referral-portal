import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { guardPage } from "@/server/authz";
import { getRequestFormContext, MAX_OPEN_REQUESTS } from "@/server/referral";
import { RequestForm } from "./request-form";

export const metadata = { title: "Ask for a referral" };

const BLOCKERS = {
  NO_PROFILE: {
    text: "Fill in your profile first. Alumni see it when you ask them for a referral.",
    href: "/profile",
    cta: "Complete profile",
  },
  NO_RESUME: {
    text: "Upload your resume first. It is sent with your request.",
    href: "/profile",
    cta: "Upload resume",
  },
  ALREADY_OPEN: {
    text: "You already have an open request with this alumnus. Wait for their answer, or withdraw it to send a new one.",
    href: "/referrals",
    cta: "See your requests",
  },
  TOO_MANY_OPEN: {
    text: `You have ${MAX_OPEN_REQUESTS} open requests. Withdraw one or wait for answers before sending more.`,
    href: "/referrals",
    cta: "See your requests",
  },
} as const;

export default async function NewReferralPage({ searchParams }: PageProps<"/referrals/new">) {
  const user = await guardPage("STUDENT");
  const { to } = await searchParams;
  const context = await getRequestFormContext(user, typeof to === "string" ? to : "");

  if (!context.ok) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Ask for a referral</h1>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Not available</h2>
            </CardTitle>
            <CardDescription>
              This alumnus is not taking referral requests right now.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/alumni?open=1">Find alumni open to referrals</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { alumnus, blocker, resume } = context;
  const name = alumnus.name ?? "this alumnus";
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Ask {name} for a referral</h1>
        <p className="text-muted-foreground">
          {alumnus.jobTitle} at {alumnus.company}
        </p>
      </div>
      {blocker ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Before you ask</h2>
            </CardTitle>
            <CardDescription>{BLOCKERS[blocker].text}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href={BLOCKERS[blocker].href}>{BLOCKERS[blocker].cta}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Your request</h2>
            </CardTitle>
            <CardDescription>
              {name} will see your profile and your resume
              {resume ? ` (${resume.fileName})` : ""}. You can withdraw the request until it is
              closed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RequestForm alumniId={alumnus.id} company={alumnus.company} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
