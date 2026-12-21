import Link from "next/link";
import { signOut } from "@/auth";
import { Logo } from "@/components/logo";
import { MainNav, type NavItem } from "@/components/main-nav";
import { BRAND } from "@/config/brand";
import { type CurrentUser, getCurrentUser } from "@/server/authz";

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/" });
}

function navItems(role: CurrentUser["role"]): NavItem[] {
  const items: NavItem[] = [{ href: "/dashboard", label: "Dashboard" }];
  if (role === "STUDENT" || role === "ADMIN") items.push({ href: "/alumni", label: "Find alumni" });
  if (role === "STUDENT") items.push({ href: "/referrals", label: "My requests" });
  if (role === "ALUMNI") items.push({ href: "/referrals/inbox", label: "Requests" });
  if (role === "STUDENT" || role === "ALUMNI") {
    items.push(
      { href: "/interviews", label: "Interviews" },
      { href: "/profile", label: "Profile" },
    );
  }
  if (role === "ADMIN") {
    items.push(
      { href: "/admin/verifications", label: "Verifications" },
      { href: "/admin/referrals", label: "Referrals" },
    );
  }
  return items;
}

export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <Link
          href={user ? "/dashboard" : "/"}
          aria-label={`${BRAND.name} home`}
          className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-white/60"
        >
          <Logo inverse />
        </Link>
        {user ? (
          <MainNav items={navItems(user.role)}>
            <form action={signOutAction}>
              <button
                type="submit"
                className="inline-flex h-9 items-center rounded-md border border-white/30 px-3 text-sm font-medium text-white outline-none hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-white/60"
              >
                Sign out
              </button>
            </form>
          </MainNav>
        ) : null}
      </div>
    </header>
  );
}
