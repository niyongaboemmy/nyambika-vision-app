"use client";

import { useSession } from "@/lib/session";

/** One translated phrase on a page the server draws. */
export function T({ k }: { k: Parameters<ReturnType<typeof useSession>["t"]>[0] }) {
  return useSession().t(k);
}
