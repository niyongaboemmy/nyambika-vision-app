"use client";

import { LOCALES, type Locale } from "@nyambika/i18n";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/kit";
import { useSession } from "@/lib/session";
import { gated } from "@/lib/site-chrome";

const LABELS: Record<Locale, string> = { rw: "Kinyarwanda", en: "English", fr: "Français", sw: "Kiswahili (beta)" };

/** Desktop footer for shopper screens (phones keep these links in the menu sheet). */
export default function SiteFooter() {
  const { me, locale, setLocale, t } = useSession();
  const groups = [
    {
      title: "Shop",
      links: [["All clothes", "/shop"], ["All makers", "/makers"], ["Tailors", "/makers?type=TAILOR"], ["Cooperatives", "/makers?type=COOPERATIVE"], ["Sellers", "/makers?type=SELLER"]],
    },
    {
      title: "You",
      links: [["MyTwin", "/mirror"], ["Wardrobe", "/wardrobe"], ["My looks", "/looks"], [t("orders.title"), "/orders"]],
    },
    {
      title: "Nyambika",
      links: [[t("trust.title"), "/trust"], [me?.roles.some((r) => r.page) ? t("studio.title") : "Sell on Nyambika", "/studio"], ["Image credits", "/credits"]],
    },
  ];
  return (
    <footer aria-label="Site" className="site-footer mt-16 hidden bg-surface-2 text-fg lg:block">
      <div className="mx-auto w-full max-w-[1280px] px-8 pb-8 pt-12">
        <div className="grid grid-cols-12 gap-8">
          <div className="col-span-5">
            <Link href="/" className="inline-flex items-center gap-2" aria-label="Nyambika, start of site">
              <Logo mark="size-9" text="text-[22px]" />
            </Link>
            <p className="mt-3 text-[15px] text-fg-muted">{t("app.tagline")}</p>
          </div>
          <nav aria-label="Footer" className="col-span-7 grid grid-cols-3 gap-8">
            {groups.map((g) => (
              <div key={g.title}>
                <h2 className="text-[13px] font-semibold text-fg-muted">{g.title}</h2>
                <ul className="mt-2">
                  {g.links.map(([label, href]) => (
                    <li key={href}><Link href={gated(href, Boolean(me))} className="inline-flex min-h-9 items-center text-[15px] font-medium hover:underline hover:underline-offset-4">{label}</Link></li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="hairline-t mt-10 flex items-center justify-between gap-6 pt-6">
          <p className="text-[13px] text-fg-muted">© {new Date().getFullYear()} Nyambika · Kigali</p>
          <div className="flex items-center gap-3">
            <select aria-label="Language" value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className="h-11 rounded-2xl bg-fill px-3 text-sm font-semibold text-fg">
              {LOCALES.map((l) => <option key={l} value={l}>{LABELS[l]}</option>)}
            </select>
            <ThemeToggle compact />
          </div>
        </div>
      </div>
    </footer>
  );
}
