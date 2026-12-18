"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import { busy, shownLooks, useMorning } from "@/lib/habits";
import { useSession } from "@/lib/session";

/** The home screen's first line for someone signed in: today's outfit on their twin, or the way to get one. */
export function MorningCard() {
  const { t, me } = useSession();
  const { data } = useMorning(Boolean(me));
  if (!me || !data || !data.owned) return null;
  const look = shownLooks(data.looks)[0];
  return (
    <Link href="/morning" className="press mx-4 mb-4 flex animate-rise items-center gap-3 rounded-[22px] bg-fill p-2.5 pr-4 lg:mx-0">
      <span className="relative grid h-[72px] w-[54px] shrink-0 place-items-center overflow-hidden rounded-[14px] bg-surface">
        {look?.image ? <img src={look.image} alt="" className="size-full object-cover object-top" /> : look ? <img src={look.items[0]?.cutout} alt="" className={`size-10 object-contain ${busy(look.status) ? "animate-pulse" : ""}`} /> : <Icon name="sunrise" className="size-7 text-accent" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold uppercase tracking-[0.08em] text-mut">{[t("morning.title"), data.weather].filter(Boolean).join(" · ")}</span>
        <span className="mt-0.5 block truncate text-[15px] font-semibold">{look ? look.items.map((i) => i.title).join(" + ") : t("morning.invite")}</span>
        {look?.reason && <span className="block truncate text-sm text-mut">{look.reason}</span>}
      </span>
      <Icon name="chevron" className="size-5 shrink-0 text-mut" />
    </Link>
  );
}
