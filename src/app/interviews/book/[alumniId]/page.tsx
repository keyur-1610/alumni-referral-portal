import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatTimeRange } from "@/lib/time";
import { guardPage } from "@/server/authz";
import { getBookingContext, MAX_UPCOMING_INTERVIEWS } from "@/server/interview";
import { BookForm } from "./book-form";

export const metadata = { title: "Book a mock interview" };

const BLOCKERS = {
  NO_PROFILE: {
    text: "Fill in your profile first. The alumnus sees it when you book.",
    href: "/profile",
    cta: "Complete profile",
  },
  ALREADY_BOOKED: {
    text: "You already have an upcoming interview with this alumnus. You can book another once it has taken place.",
    href: "/interviews",
    cta: "See your interviews",
  },
  TOO_MANY_UPCOMING: {
    text: `You can have ${MAX_UPCOMING_INTERVIEWS} upcoming interviews at a time. Cancel one or wait until one has taken place.`,
    href: "/interviews",
    cta: "See your interviews",
  },
} as const;

export default async function BookInterviewPage({
  params,
}: PageProps<"/interviews/book/[alumniId]">) {
  const user = await guardPage("STUDENT");
  const { alumniId } = await params;
  const context = await getBookingContext(user, alumniId);

  if (!context.ok) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Book a mock interview</h1>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Not available</h2>
            </CardTitle>
            <CardDescription>
              This alumnus is not offering mock interviews right now.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/alumni">Find alumni</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { alumnus, blocker, slots } = context;
  const name = alumnus.name ?? "this alumnus";
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Book a mock interview with {name}</h1>
        <p className="text-muted-foreground">
          {alumnus.jobTitle} at {alumnus.company}
        </p>
      </div>
      {blocker ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Before you book</h2>
            </CardTitle>
            <CardDescription>{BLOCKERS[blocker].text}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href={BLOCKERS[blocker].href}>{BLOCKERS[blocker].cta}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : slots.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>No free times</h2>
            </CardTitle>
            <CardDescription>
              {name} has no free interview times right now. Check back later.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/alumni">Find other alumni</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Choose a time</h2>
            </CardTitle>
            <CardDescription>
              The booking is confirmed straight away. {name} will see your name, branch and email,
              and you both get the meeting link by email. You can cancel until the interview starts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <BookForm
              slots={slots.map((slot) => ({
                id: slot.id,
                label: formatTimeRange(slot.startsAt, slot.endsAt),
              }))}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
