import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/authz";

export default async function HomePage() {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <section className="space-y-6 py-12 text-center">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
        Mock interviews and referrals from verified alumni
      </h1>
      <p className="text-muted-foreground mx-auto max-w-xl">
        Students book sessions with alumni and track referral requests in one place, instead of
        scattered messages.
      </p>
      <Button asChild size="lg">
        <Link href="/login">Sign in with email</Link>
      </Button>
    </section>
  );
}
