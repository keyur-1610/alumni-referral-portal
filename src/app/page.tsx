import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { COLLEGE } from "@/config/college";
import { getCurrentUser } from "@/server/authz";

const FEATURES = [
  {
    title: "Ask for a referral",
    body: "Find alumni at the companies you want and send a request with your resume attached. You see when they reply.",
    icon: <path d="M5 12h14M13 6l6 6-6 6" />,
  },
  {
    title: "Practise the interview",
    body: "Book a mock interview with an alumnus who has been through the process, and get written feedback afterwards.",
    icon: <path d="M4 5h16v11H8l-4 4V5z" />,
  },
  {
    title: "Only verified alumni",
    body: "An admin checks every alumnus before students can find them, so requests reach real graduates.",
    icon: <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3zM9 12l2 2 4-4" />,
  },
];

export default async function HomePage() {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <div className="space-y-12 py-6 sm:py-10">
      <section className="space-y-6">
        <p className="text-highlight-foreground bg-highlight inline-block rounded-full px-3 py-1 text-sm font-semibold">
          For {COLLEGE.name} students and alumni
        </p>
        <h1 className="text-primary max-w-2xl text-4xl leading-tight font-semibold text-balance sm:text-5xl">
          Find someone who&apos;ll vouch for you.
        </h1>
        <p className="text-muted-foreground max-w-xl text-lg">
          Referrals and mock interviews from the alumni who sat in your seat, all in one place
          instead of scattered messages.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg" className="h-11 px-5 text-base">
            <Link href="/login">Sign in with email</Link>
          </Button>
        </div>
      </section>

      <section aria-labelledby="how-it-works" className="space-y-4">
        <h2 id="how-it-works" className="text-xl font-semibold">
          How it works
        </h2>
        <ul className="grid gap-4 sm:grid-cols-3">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="bg-card space-y-3 rounded-xl border p-5">
              <span className="bg-secondary text-primary flex size-10 items-center justify-center rounded-lg">
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="size-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {feature.icon}
                </svg>
              </span>
              <h3 className="font-semibold">{feature.title}</h3>
              <p className="text-muted-foreground text-sm">{feature.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
