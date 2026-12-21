import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  type AdminReferralFilter,
  adminReferralFilterSchema,
  STALE_AFTER_DAYS,
} from "@/lib/validation/referral";
import { guardPage } from "@/server/authz";
import { type AdminReferral, listReferralsForAdmin, referralStats } from "@/server/referral";
import { ReferralStatusBadge } from "../../referrals/status-badge";

export const metadata = { title: "Referral requests (admin)" };

const STATUSES = [
  { value: "PENDING", label: "Waiting for reply" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "REFERRED", label: "Referred" },
  { value: "DECLINED", label: "Declined" },
  { value: "WITHDRAWN", label: "Withdrawn" },
  { value: "EXPIRED", label: "Expired" },
] as const;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function pageHref(filter: AdminReferralFilter, page: number): string {
  const params = new URLSearchParams();
  if (filter.status) params.set("status", filter.status);
  if (filter.company) params.set("company", filter.company);
  if (filter.person) params.set("person", filter.person);
  if (filter.stale) params.set("stale", "1");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/referrals?${query}` : "/admin/referrals";
}

export default async function AdminReferralsPage({ searchParams }: PageProps<"/admin/referrals">) {
  const admin = await guardPage("ADMIN");
  const raw = await searchParams;
  const filter = adminReferralFilterSchema.parse({
    status: first(raw.status),
    company: first(raw.company),
    person: first(raw.person),
    stale: first(raw.stale),
    page: first(raw.page),
  });
  const [result, stats] = await Promise.all([
    listReferralsForAdmin(admin, filter),
    referralStats(admin),
  ]);
  const filtered = Boolean(filter.status || filter.company || filter.person || filter.stale);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Referral requests</h1>
        <p className="text-muted-foreground">
          Every request students have sent. This page is read-only.
        </p>
      </div>

      <section aria-labelledby="totals-heading" className="space-y-2">
        <h2 id="totals-heading" className="sr-only">
          Totals
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Waiting for reply", stats.byStatus.PENDING],
            ["Accepted", stats.byStatus.ACCEPTED],
            ["Referred", stats.byStatus.REFERRED],
            ["Declined", stats.byStatus.DECLINED],
            ["Withdrawn", stats.byStatus.WITHDRAWN],
            ["Expired", stats.byStatus.EXPIRED],
            ["Sent in the last 7 days", stats.sentLastWeek],
            [`Waiting over ${STALE_AFTER_DAYS} days`, stats.stale],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border p-3">
              <dt className="text-muted-foreground text-sm">{label}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Keyed by the filters, so the fields reset when "Clear filters" navigates on the client. */}
      <form
        key={pageHref(filter, 1)}
        method="get"
        action="/admin/referrals"
        role="search"
        aria-label="Filter requests"
        className="space-y-4 rounded-xl border p-4"
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="status">Status</Label>
            <NativeSelect id="status" name="status" defaultValue={filter.status ?? ""}>
              <option value="">Any status</option>
              {STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-2">
            <Label htmlFor="company">Company</Label>
            <Input
              id="company"
              name="company"
              placeholder="e.g. Infosys"
              maxLength={100}
              defaultValue={filter.company}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="person">Student or alumnus</Label>
            <Input
              id="person"
              name="person"
              placeholder="Name or email"
              maxLength={100}
              defaultValue={filter.person}
            />
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="stale"
            value="1"
            defaultChecked={filter.stale}
            className="size-4"
          />
          Only requests waiting more than {STALE_AFTER_DAYS} days for a reply
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Filter</Button>
          {filtered ? (
            <Button asChild variant="ghost">
              <Link href="/admin/referrals">Clear filters</Link>
            </Button>
          ) : null}
        </div>
      </form>

      <p aria-live="polite" className="text-muted-foreground text-sm">
        {result.total === 0
          ? "No requests found."
          : `${result.total} ${result.total === 1 ? "request" : "requests"} found.`}
      </p>

      {result.total === 0 ? (
        <p>
          {filtered
            ? "Try other filters, or clear them."
            : "Students have not sent any requests yet."}
        </p>
      ) : (
        <ul className="space-y-4" aria-label="Referral requests">
          {result.entries.map((request) => (
            <li key={request.id}>
              <RequestCard request={request} />
            </li>
          ))}
        </ul>
      )}

      {result.pageCount > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between gap-2">
          {result.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageHref(filter, result.page - 1)}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground text-sm">
            Page {result.page} of {result.pageCount}
          </span>
          {result.page < result.pageCount ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageHref(filter, result.page + 1)}>Next</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}

function Person({ person }: { person: { name: string | null; email: string } }) {
  return (
    <>
      <span className="block">{person.name ?? "No name"}</span>
      <a href={`mailto:${person.email}`} className="break-all underline underline-offset-4">
        {person.email}
      </a>
    </>
  );
}

function RequestCard({ request }: { request: AdminReferral }) {
  const label = `${request.roleTitle} at ${request.company}`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <h2>{label}</h2>
          <ReferralStatusBadge status={request.status} />
          {request.stale ? (
            <Badge variant="destructive">Waiting {request.waitingDays} days</Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          Sent <LocalTime iso={request.createdAt.toISOString()} />
          {request.respondedAt ? (
            <>
              {". "}Answered <LocalTime iso={request.respondedAt.toISOString()} />
            </>
          ) : request.waitingDays !== null && !request.stale ? (
            `. Waiting ${request.waitingDays} ${request.waitingDays === 1 ? "day" : "days"}`
          ) : null}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted-foreground">Student</dt>
          <dd>
            <Person person={request.student} />
          </dd>
          <dt className="text-muted-foreground">Alumnus</dt>
          <dd>
            <Person person={request.alumnus} />
          </dd>
        </dl>
        <details>
          <summary className="cursor-pointer">
            Details<span className="sr-only"> of {label}</span>
          </summary>
          <div className="mt-2 space-y-3">
            <div>
              <p className="font-medium">Student&apos;s message</p>
              <p className="text-muted-foreground whitespace-pre-wrap">{request.message}</p>
            </div>
            {request.responseNote ? (
              <div>
                <p className="font-medium">Alumnus&apos;s note</p>
                <p className="text-muted-foreground whitespace-pre-wrap">{request.responseNote}</p>
              </div>
            ) : null}
            {request.jobUrl ? (
              <p className="break-all">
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
            <p>
              {request.resume.available ? (
                <a
                  href={`/resumes/${request.resume.id}`}
                  className="underline underline-offset-4"
                  download
                >
                  Download resume<span className="sr-only"> for {label}</span> (
                  {request.resume.fileName})
                </a>
              ) : (
                <span className="text-muted-foreground">
                  Resume {request.resume.fileName} was deleted by the student.
                </span>
              )}
            </p>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
