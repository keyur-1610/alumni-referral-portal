import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { guardPage, isApprovedAlumni } from "@/server/authz";
import { listReceivedRequests, type ReceivedRequest } from "@/server/referral";
import { ReferralStatusBadge } from "../status-badge";
import { RespondForm } from "./respond-form";

export const metadata = { title: "Referral requests" };

export default async function ReferralInboxPage() {
  const user = await guardPage("ALUMNI");
  const [approved, requests] = await Promise.all([
    isApprovedAlumni(user.id),
    listReceivedRequests(user),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Referral requests</h1>
        <p className="text-muted-foreground">
          Students who asked you for a referral. They are told by email when you answer.
        </p>
      </div>

      {requests.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>No requests yet</h2>
            </CardTitle>
            <CardDescription>
              {approved
                ? "Students can ask you once your profile says you are open to referrals."
                : "Students can ask you once your alumni account is verified."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href={approved ? "/profile" : "/alumni/verify"}>
                {approved ? "Edit profile" : "Verify your account"}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-4" aria-label="Referral requests">
          {requests.map((request) => (
            <li key={request.id}>
              <ReceivedRequestCard request={request} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReceivedRequestCard({ request }: { request: ReceivedRequest }) {
  const { student } = request;
  const name = student.name ?? student.email;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <h2>{name}</h2>
          <ReferralStatusBadge status={request.status} />
        </CardTitle>
        <CardDescription>
          {request.roleTitle} at {request.company}. Sent{" "}
          <LocalTime iso={request.createdAt.toISOString()} />
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {student.branch ? (
            <>
              <dt className="text-muted-foreground">Branch</dt>
              <dd>
                {student.branch}
                {student.gradYear ? `, class of ${student.gradYear}` : ""}
              </dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">Email</dt>
          <dd className="break-all">
            <a href={`mailto:${student.email}`} className="underline underline-offset-4">
              {student.email}
            </a>
          </dd>
          {request.jobUrl ? (
            <>
              <dt className="text-muted-foreground">Job posting</dt>
              <dd className="break-all">
                <a
                  href={request.jobUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="underline underline-offset-4"
                >
                  {request.jobUrl}
                </a>
              </dd>
            </>
          ) : null}
        </dl>

        <div>
          <p className="font-medium">Message</p>
          <p className="text-muted-foreground whitespace-pre-wrap">{request.message}</p>
        </div>

        {student.bio ? (
          <div>
            <p className="font-medium">About {name}</p>
            <p className="text-muted-foreground whitespace-pre-wrap">{student.bio}</p>
          </div>
        ) : null}

        {student.skills.length > 0 ? (
          <ul aria-label="Skills" className="flex flex-wrap gap-1.5">
            {student.skills.map((skill) => (
              <li key={skill}>
                <Badge variant="secondary">{skill}</Badge>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {request.resume.available ? (
            <a
              href={`/resumes/${request.resume.id}`}
              className="underline underline-offset-4"
              download
            >
              Download resume<span className="sr-only"> of {name}</span> ({request.resume.fileName})
            </a>
          ) : (
            <span className="text-muted-foreground">The student deleted this resume.</span>
          )}
          {student.linkedinUrl ? (
            <a
              href={student.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline underline-offset-4"
            >
              LinkedIn<span className="sr-only"> of {name} (opens in a new tab)</span>
            </a>
          ) : null}
          {student.githubUrl ? (
            <a
              href={student.githubUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline underline-offset-4"
            >
              GitHub<span className="sr-only"> of {name} (opens in a new tab)</span>
            </a>
          ) : null}
        </div>

        {request.responseNote ? (
          <div>
            <p className="font-medium">Your note</p>
            <p className="text-muted-foreground whitespace-pre-wrap">{request.responseNote}</p>
          </div>
        ) : null}

        <RespondForm requestId={request.id} status={request.status} student={name} />
      </CardContent>
    </Card>
  );
}
