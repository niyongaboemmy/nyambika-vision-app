"use client";

import { LOCALES, type Locale } from "@nyambika/i18n";
import { ThemeToggle } from "@/components/kit";
import { Icon, type IconName } from "@/components/icons";
import { Group, GroupRow } from "@/components/ios";
import { Chip, Sheet } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { MeasurementsView } from "@/lib/tailor";
import Link from "next/link";
import { useEffect, useState } from "react";

const LABELS: Record<Locale, string> = { rw: "Kinyarwanda", en: "English", fr: "Français", sw: "Kiswahili (beta)" };

/** Edge menu replacing the tab bar (CR-01): everything else is one tap away from the Muse. */
export function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { me, locale, setLocale, signOut, t } = useSession();
  const manages = me?.roles.some((r) => r.page);
  type Item = { href: string; icon: IconName; label: string; tone: "terra" | "violet" | "mint" | "sky" | "gold" | "red" | "stone" };
  // iOS grouped lists: you · shopping · more. Rows are links; the sheet unmounts with the page on navigation.
  const groups: { header: string; items: Item[] }[] = [
    {
      header: "You",
      items: [
        { href: "/mirror/3d", icon: "hanger", label: t("twin3d.tryIn3d"), tone: "violet" },
        { href: "/looks", icon: "heart", label: t("lib.title"), tone: "red" },
        { href: "/wardrobe", icon: "hanger", label: "Wardrobe", tone: "gold" },
      ],
    },
    {
      header: "Shopping",
      items: [
        { href: "/bag", icon: "bag", label: t("bag.title"), tone: "terra" },
        { href: "/orders", icon: "box", label: t("orders.title"), tone: "terra" },
        { href: "/custom", icon: "scissors", label: t("tailor.myOrders"), tone: "terra" },
        { href: "/makers", icon: "store", label: "Browse makers", tone: "mint" },
      ],
    },
    {
      header: "More",
      items: [
        { href: "/trust", icon: "lock", label: t("trust.title"), tone: "stone" },
        { href: "/credits", icon: "info", label: "Image credits", tone: "stone" },
        { href: "/studio", icon: "needle", label: manages ? t("studio.title") : "Sell on Nyambika", tone: "gold" },
        ...(me?.isHost ? [{ href: "/admin", icon: "settings" as IconName, label: "Host admin", tone: "stone" as const }] : []),
      ],
    },
  ];
  return (
    <Sheet open={open} onClose={onClose} detent="large">
      {me && <ProfileCard open={open} />}
      <nav aria-label="Menu" className="space-y-5">
        {groups.map((g) => (
          <Group key={g.header} header={g.header}>
            {g.items.map((i) => <GroupRow key={i.href} href={i.href} icon={i.icon} tone={i.tone} title={i.label} />)}
          </Group>
        ))}
      </nav>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 px-4">
        <span className="text-[13px] font-semibold uppercase tracking-[0.04em] text-mut">Display</span>
        <ThemeToggle />
      </div>
      <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 py-0.5" role="group" aria-label="Language">
        {LOCALES.map((l) => <Chip key={l} active={l === locale} onClick={() => setLocale(l)}>{LABELS[l]}</Chip>)}
      </div>
      <button onClick={() => { void signOut(); onClose(); }} className="press mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-mut hover:text-txt">
        <Icon name="logout" className="size-4" /> Sign out
      </button>
    </Sheet>
  );
}

/** MyTwin is the profile: one card with the shopper's photo, name, gender and size. */
function ProfileCard({ open }: { open: boolean }) {
  const { me, t } = useSession();
  const [photo, setPhoto] = useState<{ src: string; studio: boolean } | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const hasTwin = Boolean(me?.hasTwin);
  useEffect(() => {
    if (!open) return;
    let on = true;
    if (hasTwin) void api<{ twin: { preview: string; kind: string } | null }>("/twin").then((r) => on && setPhoto(r.twin && { src: r.twin.preview, studio: r.twin.kind !== "PHOTO" }), () => {});
    void api<MeasurementsView>("/measurements").then((v) => on && setSize(v.size), () => {});
    return () => void (on = false);
  }, [open, hasTwin]);
  const about = [me?.wears && t(me.wears === "MEN" ? "gender.man" : "gender.woman"), size].filter(Boolean).join(" · ");
  return (
    <Link href="/mirror" aria-label={t("mirror.title")} className="press mb-5 flex items-center gap-4 rounded-[22px] bg-fill p-3 pr-4 transition-colors hover:bg-surface-3">
      <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-surface ring-2 ring-gold ring-offset-2 ring-offset-[var(--sheet-bg)]">
        {photo ? <img src={photo.src} alt="" className={`size-full origin-top animate-fade object-cover object-top ${photo.studio ? "-translate-y-[34%] scale-[4.2]" : "translate-y-[2%] scale-[2.3]"}`} /> : <Icon name={hasTwin ? "person" : "camera"} className="size-7 text-gold" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-xl font-bold tracking-[-0.01em]">{me?.name ?? t("mirror.title")}</span>
        <span className="block truncate text-sm text-mut">{hasTwin ? about || me?.phone : "Add your photo"}</span>
      </span>
      <Icon name="chevron" className="size-4 shrink-0 text-mut" />
    </Link>
  );
}
