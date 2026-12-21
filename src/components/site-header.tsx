import Link from "next/link";
import { signOut } from "@/auth";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/authz";

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/" });
}

export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <Link href={user ? "/dashboard" : "/"} className="font-semibold">
          Alumni Portal
        </Link>
        {user ? (
          <nav aria-label="Main" className="flex flex-wrap items-center gap-1">
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard">Dashboard</Link>
            </Button>
            {user.role === "STUDENT" || user.role === "ADMIN" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/alumni">Find alumni</Link>
              </Button>
            ) : null}
            {user.role === "STUDENT" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/referrals">My requests</Link>
              </Button>
            ) : null}
            {user.role === "ALUMNI" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/referrals/inbox">Requests</Link>
              </Button>
            ) : null}
            {user.role === "STUDENT" || user.role === "ALUMNI" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/interviews">Interviews</Link>
              </Button>
            ) : null}
            {user.role === "STUDENT" || user.role === "ALUMNI" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/profile">Profile</Link>
              </Button>
            ) : null}
            {user.role === "ADMIN" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/verifications">Verifications</Link>
              </Button>
            ) : null}
            {user.role === "ADMIN" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/referrals">Referrals</Link>
              </Button>
            ) : null}
            <form action={signOutAction}>
              <Button type="submit" variant="outline" size="sm">
                Sign out
              </Button>
            </form>
          </nav>
        ) : null}
      </div>
    </header>
  );
}
