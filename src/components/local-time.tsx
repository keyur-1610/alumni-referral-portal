"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Shows a UTC timestamp in the viewer's own time zone. */
export function LocalTime({ iso }: { iso: string }) {
  const formatted = useSyncExternalStore(
    subscribe,
    () =>
      new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(iso),
      ),
    () => new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC",
  );
  return <time dateTime={iso}>{formatted}</time>;
}
