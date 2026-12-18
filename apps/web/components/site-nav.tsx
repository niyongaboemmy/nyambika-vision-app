"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { Logo } from "@/components/logo";
import type { MessageKey } from "@nyambika/i18n";
import { useSession } from "@/lib/session";
import { gated, hasSiteChrome } from "@/lib/site-chrome";

const MenuSheet = dynamic(() => import("@/components/menu").then((m) => m.MenuSheet), { ssr: false });

const LINKS: { href: string; label: MessageKey; icon: IconName; match: RegExp }[] = [
  { href: "/shop", label: "nav.shop", icon: "bag", match: /^\/shop/ },
  { href: "/makers", label: "nav.makers", icon: "store", match: /^\/(?:makers|m\/)/ },
  { href: "/mirror/3d", label: "nav.try", icon: "hanger", match: /^\/mirror\/3d/ },
  { href: "/looks", label: "nav.looks", icon: "grid", match: /^\/looks$/ },
  { href: "/mirror", label: "nav.me", icon: "user", match: /^\/(?:mirror|measurements)\/?$/ },
];

/** Desktop (lg+) navigation for shopper screens. Phones and tablets have the tab bar. */
export function SiteNav() {
  const path = usePathname() ?? "/";
  const { me, loading, t } = useSession();
  // The screen the menu was opened on. The bar outlives navigations, so leaving that screen closes the menu for good.
  const [menuAt, setMenuAt] = useState<string | null>(null);
  if (menuAt !== null && menuAt !== path) setMenuAt(null);
  if (!hasSiteChrome(path)) return null;
  const round = (on: boolean) => `hit press grid size-10 place-items-center rounded-full ${on ? "bg-fg text-surface" : "text-fg hover:bg-fill"}`;
  return (
    <header className="site-nav material hairline-b sticky top-0 z-40 hidden h-16 lg:block">
      <div className="mx-auto grid h-full w-full max-w-[1280px] grid-cols-[1fr_auto_1fr] items-center gap-4 px-8">
        <Link href="/" aria-label="Nyambika home" className="flex items-center gap-2 justify-self-start">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1">
          {LINKS.map((l) => {
            const on = l.match.test(path);
            return (
              <Link
                key={l.href}
                href={gated(l.href, loading || Boolean(me))}
                aria-current={on ? "page" : undefined}
                className={`press inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[15px] font-semibold ${on ? "bg-fill-2 text-fg" : "text-fg-muted hover:bg-fill hover:text-fg"}`}
              >
                <Icon name={l.icon} className="size-[18px]" />
                {t(l.label)}
              </Link>
            );
          })}
        </nav>
        <div className="flex min-h-10 items-center gap-1 justify-self-end">
          {loading ? null : me ? (
            <>
              <Link href="/bag" aria-label={t("bag.title")} title={t("bag.title")} aria-current={path === "/bag" ? "page" : undefined} className={round(path === "/bag")}><Icon name="bag" className="size-5" /></Link>
              <Link href="/orders" aria-label={t("orders.title")} title={t("orders.title")} aria-current={path.startsWith("/orders") ? "page" : undefined} className={round(path.startsWith("/orders"))}><Icon name="box" className="size-5" /></Link>
              <button type="button" onClick={() => setMenuAt(path)} onPointerEnter={() => void import("@/components/menu")} aria-label="Menu" aria-haspopup="dialog" className={round(false)}><Icon name="menu" className="size-5" /></button>
            </>
          ) : path === "/signin" ? null : (
            <Link href="/signin" className="press grad-cta inline-flex h-10 items-center whitespace-nowrap rounded-full px-5 text-sm font-semibold">Sign in</Link>
          )}
        </div>
      </div>
      {menuAt !== null && <MenuSheet open onClose={() => setMenuAt(null)} />}
    </header>
  );
}
