"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/kit";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

export type Gender = "WOMEN" | "MEN";

const SHAPE: Record<Gender, string> = {
  WOMEN: "M21 8c1 3 2 4 2 7 0 4-3 6-4 10L13 46h38l-6-21c-1-4-4-6-4-10 0-3 1-4 2-7M21 8c3 5 7 7 11 7s8-2 11-7M19 25c8 3 18 3 26 0",
  MEN: "M24 8 10 14 5 28l9 3 2-5v22h32V26l2 5 9-3-5-14-14-6M24 8c2 4 5 6 8 6s6-2 8-6M32 14v34M36 24h6",
};

/**
 * The shopper's gender, in two large cards. They say it themselves; nothing is read from a photo. It decides which
 * garments can be tried on, so it is asked once and changed only in the profile.
 */
export function GenderPicker({ onDone }: { onDone?: () => void }) {
  const { me, reload, t } = useSession();
  const [picked, setPicked] = useState<Gender | null>(null);
  const value = picked ?? me?.wears ?? null;
  async function choose(v: Gender) {
    if (picked) return;
    if (v === me?.wears) return onDone?.();
    setPicked(v);
    navigator.vibrate?.(8);
    try {
      await api("/auth/me", { method: "PATCH", json: { wears: v } });
      await reload();
      onDone?.();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setPicked(null); // the profile is the truth again, also when saving failed
    }
  }
  return (
    <div role="radiogroup" aria-label={t("gender.title")} className="grid grid-cols-2 gap-3">
      {(["WOMEN", "MEN"] as const).map((g) => (
        <button key={g} type="button" role="radio" aria-checked={value === g} onClick={() => void choose(g)} className={`press group relative grid justify-items-center gap-3 rounded-[22px] px-4 pb-5 pt-7 text-[17px] font-bold transition-[background-color,box-shadow] duration-300 ${value === g ? "bg-fg text-surface shadow-e2" : "bg-fill ring-1 ring-inset ring-line hover:bg-surface-3"}`}>
          <svg viewBox="0 0 64 54" className="h-20 transition-transform duration-500 ease-[var(--ease-spring)] group-hover:-translate-y-1 group-hover:scale-105" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d={SHAPE[g]} /></svg>
          {t(g === "WOMEN" ? "gender.woman" : "gender.man")}
          {value === g && <span aria-hidden className="absolute right-3 top-3 grid size-7 animate-pop place-items-center rounded-full bg-[#0f8a5f] text-[#fff]"><Icon name="check" className="size-4" /></span>}
        </button>
      ))}
    </div>
  );
}
