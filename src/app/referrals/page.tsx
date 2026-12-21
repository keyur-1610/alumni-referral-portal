import { CheckCircle2Icon } from "lucide-react";
import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EXPIRE_AFTER_DAYS } from "@/lib/validation/referral";
import { guardPage } from "@/server/authz";
import { listSentRequests, OPEN_STATUSES, type SentRequest } from "@/server/referral";
import { ReferralStatusBadge } from "./status-badge";
import { WithdrawForm } from "./withdraw-form";

export const metadata = { title: "Your referral requests" };

export default async function ReferralsPage({ searchParams }: PageProps<"/referrals">) {
  const user = await guardPage("STUDENT");
  const { sent } = await searchParams;
  const requests = await listSentRequests(user);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Your referral requests</h1>
          <p className="text-muted-foreground">Track every request you have sent to alumni.</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/alumni?open=1">Find alumni</Link>
        </Button>
      </div>

      {sent === "1" ? (
        <Alert role="status">
          <CheckCircle2Icon />
          <AlertDescription>Request sent. We emailed the alumnus.</AlertDescription>
        </Alert>
      ) : null}

      {requests.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>No requests yet</h2>
            </CardTitle>
            <CardDescription>
              Find an alumnus who is open to referrals and ask them from their card. Requests with
              no answer after {EXPIRE_AFTER_DAYS} days expire.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <ul className="space-y-4" aria-label="Referral requests">
          {requests.map((request) => (
            <li key={request.id}>
              <SentRequestCard request={request} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SentRequestCard({ request }: { request: SentRequest }) {
  const alumnus = request.alumnus.name ?? "Alumnus";
  const label = `${request.roleTitle} at ${request.company}`;
  const open = OPEN_STATUSES.includes(request.status);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <h2>{label}</h2>
          <ReferralStatusBadge status={request.status} />
        </CardTitle>
        <CardDescription>
          Asked {alumnus}
          {request.alumnus.jobTitle ? `, ${request.alumnus.jobTitle}` : ""} on{" "}
          <LocalTime iso={request.createdAt.toISOString()} />
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {request.status === "EXPIRED" ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="text-muted-foreground">
              {alumnus} did not answer within {EXPIRE_AFTER_DAYS} days, so this request expired and
              your resume is no longer shared with them.
            </p>
            <Button asChild size="sm" variant="outline">
              <Link href={`/referrals/new?to=${request.alumnus.id}`}>
                Ask again<span className="sr-only"> for {label}</span>
              </Link>
            </Button>
          </div>
        ) : null}
        {request.responseNote ? (
          <div>
            <p className="font-medium">Note from {alumnus}</p>
            <p className="text-muted-foreground whitespace-pre-wrap">{request.responseNote}</p>
          </div>
        ) : null}
        <details>
          <summary className="cursor-pointer">Your message</summary>
          <p className="text-muted-foreground mt-2 whitespace-pre-wrap">{request.message}</p>
          {request.jobUrl ? (
            <p className="mt-2 break-all">
              Job posting:{" "}
              <a
                href={request.jobUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="underline underline-offset-4"
              >
                {request.jobUrl}
              </a>
            </p>
          ) : null}
          <p className="mt-2">
            Resume sent: {request.resume.fileName}
            {request.resume.available ? "" : " (deleted)"}
          </p>
        </details>
        <WithdrawForm requestId={request.id} label={label} open={open} />
      </CardContent>
    </Card>
  );
}
