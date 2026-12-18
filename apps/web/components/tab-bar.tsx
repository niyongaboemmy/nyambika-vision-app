"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import { useSession } from "@/lib/session";
import { gated } from "@/lib/site-chrome";
import type { MessageKey } from "@nyambika/i18n";

export const NAV: { href: string; label: MessageKey; icon: IconName; match: RegExp }[] = [
  { href: "/", label: "nav.home", icon: "home", match: /^\/(?:muse)?$/ },
  { href: "/shop", label: "nav.shop", icon: "bag", match: /^\/(?:shop|makers|m\/)/ },
  { href: "/mirror/3d", label: "nav.try", icon: "hanger", match: /^\/mirror\/3d/ },
  { href: "/looks", label: "nav.looks", icon: "grid", match: /^\/looks$/ },
  { href: "/mirror", label: "nav.me", icon: "user", match: /^\/(?:mirror|measurements)\/?$/ },
];

/** Screens to move between. Steps with their own bottom action (trying on, bag, a garment) keep the space for it. */
const ON = /^\/(?:|shop|makers|looks|mirror|orders|wardrobe|m\/[^/]+)\/?$/;

/** The phone and tablet navigation bar; large screens have the same places in the bar on top. */
export function TabBar() {
  const path = usePathname() ?? "/";
  const { me, loading, t } = useSession();
  if (!ON.test(path)) return null;
  return (
    <nav aria-label="Main" className="tab-bar material fixed inset-x-0 bottom-0 z-40 lg:hidden">
      <ul className="mx-auto grid h-16 max-w-[520px] grid-cols-5">
        {NAV.map((n) => {
          const on = n.match.test(path);
          const main = n.href === "/mirror/3d";
          return (
            <li key={n.href}>
              <Link href={gated(n.href, loading || Boolean(me))} aria-current={on ? "page" : undefined} className={`press flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold ${on ? "text-fg" : "text-fg-muted"}`}>
                {main ? (
                  <span className="grad-cta -mt-7 grid size-14 place-items-center rounded-full shadow-e3 ring-4 ring-surface"><Icon name={n.icon} className="size-6" /></span>
                ) : (
                  <Icon name={n.icon} filled={on} className="size-6" />
                )}
                <span className={main ? "-mt-0.5" : ""}>{t(n.label)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
