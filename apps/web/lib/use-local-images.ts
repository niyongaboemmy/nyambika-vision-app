"use client";

import { useCallback, useEffect, useRef } from "react";

/** Signed image links last minutes; a copy held by the page lets the shopper dress and undress for as long as they like. */
export function useLocalImages() {
  const urls = useRef(new Map<string, string>());
  useEffect(() => {
    const held = urls.current;
    return () => {
      held.forEach((u) => URL.revokeObjectURL(u));
      held.clear();
    };
  }, []);
  return useCallback(async (src: string) => {
    const known = urls.current.get(src);
    if (known) return known;
    const r = await fetch(src);
    if (!r.ok) throw new Error("Your photo didn't load. Try again.");
    const url = URL.createObjectURL(await r.blob());
    urls.current.set(src, url);
    return url;
  }, []);
}
