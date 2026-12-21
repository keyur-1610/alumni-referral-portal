import { TIME_ZONE } from "@/config/college";

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * Reads a `datetime-local` value ("2026-12-25T18:30"), which has no time zone, as a
 * time in TIME_ZONE. Returns null for anything else, including dates that do not exist.
 */
export function parseLocalDateTime(value: string): Date | null {
  const trimmed = value.trim();
  if (!LOCAL_DATE_TIME.test(trimmed)) return null;
  const date = new Date(`${trimmed}:00${TIME_ZONE.offset}`);
  if (Number.isNaN(date.getTime())) return null;
  // Rejects dates that do not exist, such as 31 February.
  if (toLocalInputValue(date) !== trimmed) return null;
  return date;
}

function parts(date: Date): Record<string, string> {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE.id,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
}

/** The `datetime-local` value for `date` in TIME_ZONE, e.g. "2026-12-25T18:30". */
export function toLocalInputValue(date: Date): string {
  const p = parts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const DATE = new Intl.DateTimeFormat("en-IN", {
  timeZone: TIME_ZONE.id,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const TIME = new Intl.DateTimeFormat("en-IN", {
  timeZone: TIME_ZONE.id,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** e.g. "Fri, 25 Dec 2026". Built from parts, since locales differ in their commas. */
function formatDate(date: Date): string {
  const p = Object.fromEntries(DATE.formatToParts(date).map((part) => [part.type, part.value]));
  return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
}

/** e.g. "Fri, 25 Dec 2026, 6:30 pm IST". Same output on server and browser. */
export function formatDateTime(date: Date): string {
  return `${formatDate(date)}, ${TIME.format(date)} ${TIME_ZONE.label}`;
}

/** e.g. "Fri, 25 Dec 2026, 6:30 pm to 7:15 pm IST". */
export function formatTimeRange(start: Date, end: Date): string {
  return `${formatDate(start)}, ${TIME.format(start)} to ${TIME.format(end)} ${TIME_ZONE.label}`;
}
