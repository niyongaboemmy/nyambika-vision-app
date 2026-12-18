"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 1024px)"; // Tailwind `lg`

/** True on desktop widths (false while server-rendering). Only for work phones should skip, such as fetching
 *  desktop-only content; plain layout differences belong in `lg:` classes. */
export function useDesktop() {
  return useSyncExternalStore(
    (f) => {
      const q = window.matchMedia(QUERY);
      q.addEventListener("change", f);
      return () => q.removeEventListener("change", f);
    },
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
