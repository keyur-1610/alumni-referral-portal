import { BRAND } from "@/config/brand";
import { cn } from "@/lib/utils";

const { navy, amber } = BRAND.colors;

/**
 * The mark: a path from a student (amber dot) up to an alumnus (top dot).
 * `inverse` is for dark backgrounds such as the header.
 */
export function LogoMark({
  inverse = false,
  className,
}: {
  inverse?: boolean;
  className?: string;
}) {
  const tile = inverse ? "#FFFFFF" : navy;
  const line = inverse ? navy : "#FFFFFF";
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="64" height="64" rx="14" fill={tile} />
      <path
        d="M18 46 C18 30 30 18 46 18"
        fill="none"
        stroke={line}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="18" cy="46" r="7" fill={amber} />
      <circle cx="46" cy="18" r="7" fill={line} />
    </svg>
  );
}

/** Mark plus wordmark. The full name shows from `lg` up, the short name below that. */
export function Logo({ inverse = false, className }: { inverse?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark inverse={inverse} />
      <span className="font-heading text-lg leading-none font-bold tracking-tight">
        <span className="lg:hidden">{BRAND.shortName}</span>
        <span className="hidden lg:inline">{BRAND.name}</span>
      </span>
    </span>
  );
}
