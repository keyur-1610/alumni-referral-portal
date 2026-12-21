import { BriefcaseIcon, GraduationCapIcon, MapPinIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { directoryFilterSchema, type DirectoryFilter } from "@/lib/validation/profile";
import { guardPage } from "@/server/authz";
import { type DirectoryEntry, searchAlumni } from "@/server/profile";

export const metadata = { title: "Find alumni" };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function pageHref(filter: DirectoryFilter, page: number): string {
  const params = new URLSearchParams();
  if (filter.company) params.set("company", filter.company);
  if (filter.skill) params.set("skill", filter.skill);
  if (filter.open) params.set("open", "1");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/alumni?${query}` : "/alumni";
}

export default async function AlumniDirectoryPage({ searchParams }: PageProps<"/alumni">) {
  const user = await guardPage("STUDENT", "ADMIN");
  const raw = await searchParams;
  const filter = directoryFilterSchema.parse({
    company: first(raw.company),
    skill: first(raw.skill),
    open: first(raw.open),
    page: first(raw.page),
  });
  const result = await searchAlumni(user, filter);
  const filtered = Boolean(filter.company || filter.skill || filter.open);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Find alumni</h1>
        <p className="text-muted-foreground">Verified alumni of Parul University.</p>
      </div>

      {/* Keyed by the filters, so the fields reset when "Clear filters" navigates on the client. */}
      <form
        key={pageHref(filter, 1)}
        method="get"
        action="/alumni"
        role="search"
        className="space-y-4 rounded-xl border p-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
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
            <Label htmlFor="skill">Skill</Label>
            <Input
              id="skill"
              name="skill"
              placeholder="e.g. React"
              maxLength={30}
              defaultValue={filter.skill}
            />
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="open"
            value="1"
            defaultChecked={filter.open}
            className="size-4"
          />
          Only alumni open to referrals
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Search</Button>
          {filtered ? (
            <Button asChild variant="ghost">
              <Link href="/alumni">Clear filters</Link>
            </Button>
          ) : null}
        </div>
      </form>

      <p aria-live="polite" className="text-muted-foreground text-sm">
        {result.total === 0
          ? "No alumni found."
          : `${result.total} ${result.total === 1 ? "alumnus" : "alumni"} found.`}
      </p>

      {result.total === 0 ? (
        <p>
          {filtered
            ? "Try a different company or skill, or clear the filters."
            : "No verified alumni have filled in their profile yet."}
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {result.entries.map((entry) => (
            <li key={entry.userId}>
              <AlumniCard entry={entry} canAsk={user.role === "STUDENT"} />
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

function AlumniCard({ entry, canAsk }: { entry: DirectoryEntry; canAsk: boolean }) {
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <h2>{entry.name ?? "Alumnus"}</h2>
          {entry.openToReferrals ? <Badge variant="highlight">Open to referrals</Badge> : null}
          {entry.openToInterviews ? <Badge variant="secondary">Mock interviews</Badge> : null}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ul className="space-y-1">
          <li className="flex gap-2">
            <BriefcaseIcon
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <span>
              {entry.jobTitle} at <strong>{entry.company}</strong>
            </span>
          </li>
          <li className="flex gap-2">
            <GraduationCapIcon
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <span>
              {entry.branch}, class of {entry.gradYear}
            </span>
          </li>
          {entry.location ? (
            <li className="flex gap-2">
              <MapPinIcon
                className="text-muted-foreground mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <span>{entry.location}</span>
            </li>
          ) : null}
        </ul>
        {entry.bio ? <p className="text-muted-foreground">{entry.bio}</p> : null}
        {entry.skills.length > 0 ? (
          <ul aria-label="Skills" className="flex flex-wrap gap-1.5">
            {entry.skills.map((skill) => (
              <li key={skill}>
                <Badge variant="secondary">{skill}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
        {entry.linkedinUrl ? (
          <a
            href={entry.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-block underline underline-offset-4"
          >
            LinkedIn profile
            <span className="sr-only"> of {entry.name ?? "this alumnus"} (opens in a new tab)</span>
          </a>
        ) : null}
        {canAsk && (entry.openToReferrals || entry.openToInterviews) ? (
          <div className="flex flex-wrap gap-2">
            {entry.openToReferrals ? (
              <Button asChild size="sm">
                <Link href={`/referrals/new?to=${entry.userId}`}>
                  Ask for a referral
                  <span className="sr-only"> from {entry.name ?? "this alumnus"}</span>
                </Link>
              </Button>
            ) : null}
            {entry.openToInterviews ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/interviews/book/${entry.userId}`}>
                  Book a mock interview
                  <span className="sr-only"> with {entry.name ?? "this alumnus"}</span>
                </Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
