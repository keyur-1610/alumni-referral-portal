import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatTimeRange, toLocalInputValue } from "@/lib/time";
import { INTERVIEW_TYPES, MAX_DAYS_AHEAD, MIN_LEAD_HOURS } from "@/lib/validation/interview";
import { guardPage, isApprovedAlumni } from "@/server/authz";
import { listMySlots, type MySlot } from "@/server/interview";
import { DeleteSlotForm } from "./delete-slot-form";
import { SlotForm } from "./slot-form";

export const metadata = { title: "Your interview times" };

const HOUR = 60 * 60 * 1000;

export default async function InterviewSlotsPage() {
  const user = await guardPage("ALUMNI");
  const [approved, profile, slots, lastSlot] = await Promise.all([
    isApprovedAlumni(user.id),
    db.alumniProfile.findUnique({
      where: { userId: user.id },
      select: { openToInterviews: true },
    }),
    listMySlots(user),
    db.interviewSlot.findFirst({
      where: { alumniId: user.id },
      orderBy: { createdAt: "desc" },
      select: { meetingUrl: true },
    }),
  ]);
  // Page render time is the reference for the picker bounds; the server checks again on save.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  const blocker = !approved
    ? {
        text: "Students can book you once your alumni account is verified.",
        href: "/alumni/verify",
        cta: "Verify your account",
      }
    : !profile
      ? {
          text: "Fill in your profile before adding interview times.",
          href: "/profile",
          cta: "Complete profile",
        }
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Your interview times</h1>
          <p className="text-muted-foreground">
            Add times you are free for a mock interview. A student can book each one.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/interviews">Booked interviews</Link>
        </Button>
      </div>

      {blocker ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Before you add times</h2>
            </CardTitle>
            <CardDescription>{blocker.text}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href={blocker.href}>{blocker.cta}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {!profile?.openToInterviews ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Students cannot see your times yet</h2>
                </CardTitle>
                <CardDescription>
                  Turn on “Open to mock interviews” in your profile so students can book them.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline">
                  <Link href="/profile">Edit profile</Link>
                </Button>
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Add a time</h2>
              </CardTitle>
              <CardDescription>
                At least {MIN_LEAD_HOURS} hours from now and within the next {MAX_DAYS_AHEAD} days.
                Times are in IST.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <SlotForm
                min={toLocalInputValue(new Date(now + MIN_LEAD_HOURS * HOUR))}
                max={toLocalInputValue(new Date(now + MAX_DAYS_AHEAD * 24 * HOUR))}
                defaultMeetingUrl={lastSlot?.meetingUrl ?? ""}
              />
            </CardContent>
          </Card>
        </>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Coming up</h2>
        {slots.length === 0 ? (
          <p className="text-muted-foreground">You have no interview times coming up.</p>
        ) : (
          <ul className="space-y-3" aria-label="Your interview times">
            {slots.map((slot) => (
              <li key={slot.id}>
                <SlotRow slot={slot} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SlotRow({ slot }: { slot: MySlot }) {
  const when = formatTimeRange(slot.startsAt, slot.endsAt);
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4 text-sm">
      <div className="space-y-1">
        <p className="font-medium">
          <time dateTime={slot.startsAt.toISOString()}>{when}</time>
        </p>
        {slot.booking ? (
          <p className="flex flex-wrap items-center gap-2">
            <Badge>Booked</Badge>
            {INTERVIEW_TYPES[slot.booking.type]} interview with{" "}
            {slot.booking.studentName ?? "a student"}
          </p>
        ) : (
          <p className="text-muted-foreground">Free</p>
        )}
      </div>
      {slot.booking ? (
        <Button asChild variant="ghost" size="sm">
          <Link href="/interviews">
            Manage<span className="sr-only"> the interview on {when}</span>
          </Link>
        </Button>
      ) : (
        <DeleteSlotForm slotId={slot.id} label={`the time on ${when}`} />
      )}
    </div>
  );
}
