"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type NavItem = { href: string; label: string };

function isCurrent(pathname: string, href: string, items: NavItem[]): boolean {
  if (pathname !== href && !pathname.startsWith(`${href}/`)) return false;
  // "/referrals" must not light up on "/referrals/inbox" when that has its own item.
  return !items.some((other) => other.href.length > href.length && pathname.startsWith(other.href));
}

const linkBase =
  "rounded-md px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-white/60";

/**
 * Header navigation on the navy bar. Inline from `md` up; behind a Menu button below that,
 * so the header stays one row on phones.
 */
export function MainNav({ items, children }: { items: NavItem[]; children: React.ReactNode }) {
  const pathname = usePathname();
  // The menu is open for one path only, so following a link closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  const links = (mobile: boolean) =>
    items.map((item) => {
      const current = isCurrent(pathname, item.href, items);
      return (
        <li key={item.href}>
          <Link
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              linkBase,
              mobile ? "flex h-11 items-center" : "inline-flex h-9 items-center",
              current
                ? "bg-white/15 text-white"
                : "text-slate-200 hover:bg-white/10 hover:text-white",
            )}
          >
            {item.label}
          </Link>
        </li>
      );
    });

  return (
    <>
      <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
        <ul className="flex items-center gap-1">{links(false)}</ul>
        <div className="ml-2">{children}</div>
      </nav>

      <div className="md:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpenOn(open ? null : pathname)}
          className={cn(
            linkBase,
            "inline-flex h-10 items-center gap-2 border border-white/30 text-white hover:bg-white/10",
          )}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          Menu
        </button>
      </div>
      <nav
        id="mobile-nav"
        aria-label="Main"
        hidden={!open}
        className="basis-full border-t border-white/15 pt-2 pb-1 md:hidden"
      >
        <ul className="flex flex-col gap-1">{links(true)}</ul>
        <div className="mt-2 border-t border-white/15 pt-3">{children}</div>
      </nav>
    </>
  );
}
