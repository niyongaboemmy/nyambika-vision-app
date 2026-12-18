"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { hasSiteChrome } from "@/lib/site-chrome";
import { useDesktop } from "@/lib/use-desktop";

const SiteFooter = dynamic(() => import("@/components/site-footer"), { ssr: false });

/** The footer sits below the first screenful and only on desktop, so phones never download it. */
export function SiteFooterSlot() {
  const path = usePathname() ?? "/";
  return useDesktop() && hasSiteChrome(path) ? <SiteFooter /> : null;
}
