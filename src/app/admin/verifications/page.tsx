import { LocalTime } from "@/components/local-time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { guardPage } from "@/server/authz";
import { listPendingVerifications } from "@/server/verification";
import { ReviewForm } from "./review-form";

export const metadata = { title: "Alumni verifications" };

export default async function AdminVerificationsPage() {
  const admin = await guardPage("ADMIN");
  const pending = await listPendingVerifications(admin);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Alumni verifications</h1>
        <p className="text-muted-foreground">
          These alumni confirmed their college email. Approve only people you can confirm are
          graduates.
        </p>
      </div>
      {pending.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>All caught up</h2>
            </CardTitle>
            <CardDescription>No requests are waiting for review.</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <ul className="space-y-4" aria-label="Pending requests">
          {pending.map((request) => {
            const applicant = request.user.name ?? request.user.email;
            return (
              <li key={request.id}>
                <Card>
                  <CardHeader>
                    <CardTitle>
                      <h2>{applicant}</h2>
                    </CardTitle>
                    <CardDescription>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                        <dt>College email</dt>
                        <dd className="text-foreground break-all">{request.collegeEmail}</dd>
                        <dt>Sign-in email</dt>
                        <dd className="break-all">{request.user.email}</dd>
                        <dt>Requested</dt>
                        <dd>
                          <LocalTime iso={request.createdAt.toISOString()} />
                        </dd>
                      </dl>
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ReviewForm requestId={request.id} applicant={applicant} />
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
