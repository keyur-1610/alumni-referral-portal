import { CheckCircle2Icon } from "lucide-react";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatTimeRange } from "@/lib/time";
import { INTERVIEW_TYPES, RATINGS } from "@/lib/validation/interview";
import { guardPage } from "@/server/authz";
import { type InterviewItem, listMyInterviews } from "@/server/interview";
import { CancelForm } from "./cancel-form";
import { OutcomeForm } from "./outcome-form";
import { InterviewStatusBadge } from "./status-badge";

export const metadata = { title: "Mock interviews" };

export default async function InterviewsPage({ searchParams }: PageProps<"/interviews">) {
  const user = await guardPage("STUDENT", "ALUMNI");
  const viewer = user.role === "ALUMNI" ? "ALUMNI" : "STUDENT";
  const { booked } = await searchParams;
  const interviews = await listMyInterviews(user);

  // One list, so a card keeps its confirmation message when its status changes.
  // Alumni see interviews waiting for their feedback first.
  const ordered =
    viewer === "ALUMNI"
      ? [
          ...interviews.filter((i) => i.awaitingOutcome),
          ...interviews.filter((i) => !i.awaitingOutcome),
        ]
      : interviews;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Mock interviews</h1>
          <p className="text-muted-foreground">
            {viewer === "ALUMNI"
              ? "Interviews students booked with you. All times are in IST."
              : "Practise with verified alumni. All times are in IST."}
          </p>
        </div>
        <Button asChild variant="outline">
          {viewer === "ALUMNI" ? (
            <Link href="/interviews/slots">Your interview times</Link>
          ) : (
            <Link href="/alumni">Find alumni</Link>
          )}
        </Button>
      </div>

      {booked === "1" ? (
        <Alert role="status">
          <CheckCircle2Icon />
          <AlertDescription>
            Interview booked. We emailed you and the alumnus the details.
          </AlertDescription>
        </Alert>
      ) : null}

      {interviews.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>No interviews yet</h2>
            </CardTitle>
            <CardDescription>
              {viewer === "ALUMNI"
                ? "Add times you are free, and turn on “Open to mock interviews” in your profile. Students can then book them."
                : "Find an alumnus who offers mock interviews and book a time from their card."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              {viewer === "ALUMNI" ? (
                <Link href="/interviews/slots">Add interview times</Link>
              ) : (
                <Link href="/alumni">Find alumni</Link>
              )}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-4" aria-label="Mock interviews">
          {ordered.map((interview) => (
            <li key={interview.id}>
              <InterviewCard interview={interview} viewer={viewer} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function InterviewCard({
  interview,
  viewer,
}: {
  interview: InterviewItem;
  viewer: "STUDENT" | "ALUMNI";
}) {
  const name = interview.other.name ?? interview.other.email;
  const kind = `${INTERVIEW_TYPES[interview.type]} interview`;
  const when = formatTimeRange(interview.startsAt, interview.endsAt);
  const label = `${kind} with ${name}`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <h2>{label}</h2>
          <InterviewStatusBadge interview={interview} viewer={viewer} />
        </CardTitle>
        <CardDescription>
          <time dateTime={interview.startsAt.toISOString()}>{when}</time>
          {interview.other.detail ? <span className="block">{interview.other.detail}</span> : null}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {interview.upcoming || interview.awaitingOutcome ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">Meeting link</dt>
            <dd className="break-all">
              <a
                href={interview.meetingUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="underline underline-offset-4"
              >
                {interview.meetingUrl}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </dd>
            <dt className="text-muted-foreground">Email</dt>
            <dd className="break-all">
              <a href={`mailto:${interview.other.email}`} className="underline underline-offset-4">
                {interview.other.email}
              </a>
            </dd>
          </dl>
        ) : null}

        {interview.focusNote ? (
          <div>
            <p className="font-medium">
              {viewer === "ALUMNI" ? "What they want to practise" : "What you asked to practise"}
            </p>
            <p className="text-muted-foreground whitespace-pre-wrap">{interview.focusNote}</p>
          </div>
        ) : null}

        {interview.status === "CANCELLED" && interview.cancelReason ? (
          <div>
            <p className="font-medium">
              {interview.cancelledBy === viewer ? "Your reason" : "Their reason"}
            </p>
            <p className="text-muted-foreground whitespace-pre-wrap">{interview.cancelReason}</p>
          </div>
        ) : null}

        {interview.feedback ? (
          <div className="space-y-2 rounded-lg border p-4">
            <p className="font-medium">Feedback</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              {RATINGS.map((rating) => (
                <div key={rating.key} className="contents">
                  <dt className="text-muted-foreground">{rating.label}</dt>
                  <dd>{interview.feedback![rating.key]} out of 5</dd>
                </div>
              ))}
            </dl>
            <p className="whitespace-pre-wrap">{interview.feedback.notes}</p>
          </div>
        ) : null}

        {viewer === "STUDENT" && interview.awaitingOutcome ? (
          <p className="text-muted-foreground">
            {name} will mark this interview and leave feedback.
          </p>
        ) : null}

        <CancelForm interviewId={interview.id} label={label} open={interview.upcoming} />
        {viewer === "ALUMNI" ? (
          <OutcomeForm interviewId={interview.id} student={name} open={interview.awaitingOutcome} />
        ) : null}
      </CardContent>
    </Card>
  );
}
