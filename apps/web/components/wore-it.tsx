"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/kit";
import { toggleWorn, useWornToday, type WearSource } from "@/lib/diary";
import { useSession } from "@/lib/session";

/**
 * "I wore this": one tap puts it in the look diary for today; tap again to take it back. `round` is the small
 * version for a picture's corner; the pill shows a link to the diary once it is marked.
 */
export function WoreIt({ source, id, round = false, className = "" }: { source: WearSource; id: string; round?: boolean; className?: string }) {
  const { me, t } = useSession();
  const worn = useWornToday();
  const entry = worn.get(`${source}:${id}`);
  const [working, setWorking] = useState(false);
  if (!me) return null;

  async function tap() {
    setWorking(true);
    try {
      await toggleWorn(source, id, entry);
      if (!entry && navigator.vibrate) navigator.vibrate(12);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setWorking(false);
    }
  }

  const on = Boolean(entry);
  if (round)
    return (
      <button type="button" aria-pressed={on} aria-label={t(on ? "diary.wornToday" : "diary.wore")} title={t(on ? "diary.wornToday" : "diary.wore")} disabled={working} onClick={() => void tap()} className={`press grid size-9 place-items-center rounded-full shadow-e1 transition-colors ${on ? "bg-[#2e7d4f] text-[#fff]" : "bg-surface/90 text-txt"} ${className}`}>
        <Icon name={on ? "check" : "diary"} className="size-[18px]" />
      </button>
    );
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <button type="button" aria-pressed={on} disabled={working} onClick={() => void tap()} className={`press inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors ${on ? "bg-[#2e7d4f] text-[#fff]" : "bg-fill text-txt"}`}>
        <Icon name={on ? "check" : "diary"} className="size-4" /> {t(on ? "diary.wornToday" : "diary.wore")}
      </button>
      {on && <Link href="/diary" aria-label={t("diary.title")} className="press grid size-11 place-items-center rounded-full text-mut hover:bg-fill"><Icon name="chevron" className="size-4" /></Link>}
    </span>
  );
}
