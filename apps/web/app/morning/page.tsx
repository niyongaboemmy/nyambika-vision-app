"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { ShopperSwitch } from "@/components/shopper-switch";
import { Making, TwinStage } from "@/components/twin-stage";
import { Button, ErrorNote, Screen, TopBar } from "@/components/ui";
import { WoreIt } from "@/components/wore-it";
import { api } from "@/lib/api";
import { busy, type Habit, type Morning, PLACES, shownLooks, useMorning } from "@/lib/habits";
import { useSession } from "@/lib/session";

const SeeItMove = dynamic(() => import("@/components/see-it-move").then((m) => m.SeeItMove), { ssr: false });
const LightTest = dynamic(() => import("@/components/light-test").then((m) => m.LightTest), { ssr: false });
const HOURS = [5, 6, 7, 8, 9, 10];

/**
 * Morning mirror: today's outfit from what they own, on their twin, for the weather and their plans. "Another" makes
 * the next one. Below, the habits: the morning picture (hour, town) and the shop shown on their twin.
 */
export default function MorningPage() {
  const { t } = useSession();
  const { data, error, setData, reload } = useMorning();
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState<unknown>(null);
  const [asking, setAsking] = useState(false);
  const looks = shownLooks(data?.looks ?? []);
  const look = looks[Math.min(at, looks.length - 1)];

  // A new one was asked for: show it as soon as it exists.
  useEffect(() => { if (looks.length) setAt((i) => Math.min(i, looks.length - 1)); }, [looks.length]);

  async function call(path: string, next = false) {
    setFailed(null);
    setAsking(true);
    try {
      const r = await api<Morning>(path, { method: "POST" });
      setData(r);
      if (next) setAt(shownLooks(r.looks).length - 1);
    } catch (e) {
      setFailed(e);
    } finally {
      setAsking(false);
    }
  }

  async function set(p: Partial<Habit>) {
    if (!data) return;
    setData({ ...data, habit: { ...data.habit, ...p } });
    try {
      await api("/habits", { method: "POST", json: p });
      reload();
    } catch (e) {
      setFailed(e);
    }
  }

  const empty = data && data.owned === 0;
  return (
    <Screen className="pb-12">
      <TopBar back title={t("morning.title")} />
      <main className="mx-auto max-w-xl px-4">
        <ErrorNote error={error ?? failed} />
        <p className="text-center text-sm font-semibold text-mut">{data ? [data.weather, data.habit.place].filter(Boolean).join(" · ") : " "}</p>

        <section aria-label={t("morning.today")} className="mt-3">
          <div className="mx-auto w-[min(100%,calc(58dvh*2/3))]">
            {look?.image ? (
              <TwinStage now={{ src: look.image, alt: `${look.items.map((i) => i.title).join(", ")}. AI preview` }} by={at ? "next" : "reveal"} before={null} onSwipe={looks.length > 1 ? (s) => setAt((i) => Math.max(0, Math.min(looks.length - 1, i + s))) : undefined} className="w-full">
                <LightTest src={look.image} />
                <SeeItMove src={look.image} category={look.items.find((i) => ["dress", "skirt"].includes(i.category))?.category ?? "top"} />
              </TwinStage>
            ) : (
              <div className="relative grid aspect-[2/3] w-full place-items-center overflow-hidden rounded-[28px] bg-fill shadow-e2">
                {look ? (
                  <>
                    <div className="flex items-end gap-2 px-8">
                      {look.items.map((i) => <img key={i.id} src={i.cutout} alt={i.title} className={`max-h-[46%] w-1/2 object-contain drop-shadow-xl ${busy(look.status) ? "animate-pulse" : ""}`} />)}
                    </div>
                    {busy(look.status) && <><span aria-hidden className="tw-sheen" /><Making key={look.id} usual={110 * look.items.length} cutout={look.items[0]?.cutout ?? null} /></>}
                    {!busy(look.status) && <p className="absolute inset-x-6 bottom-5 rounded-full bg-[#1c1714]/75 px-4 py-2 text-center text-sm font-semibold text-[#fff]">{t("own.notClear")}</p>}
                  </>
                ) : empty ? (
                  <div className="grid justify-items-center gap-3 px-8 text-center">
                    <Icon name="hanger" className="size-10 text-mut" />
                    <p className="font-semibold">{t("morning.empty")}</p>
                    <Link href="/closet" className="press inline-flex min-h-11 items-center rounded-full bg-surface px-5 font-semibold shadow-e1">{t("own.addPhoto")}</Link>
                  </div>
                ) : (
                  <button type="button" disabled={!data || asking} onClick={() => void call("/habits/morning/today")} className="try-cta grid min-h-[56px] w-fit">
                    <span className="try-cta-face px-6 text-[16px]"><Icon name="sunrise" className="try-cta-spark size-5" /> {t("morning.dressMe")}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {look && (
            <div className="mt-4 flex items-center gap-3">
              <div className="flex -space-x-2">
                {look.items.map((i) => <span key={i.id} className="grid size-12 place-items-center overflow-hidden rounded-full bg-fill ring-2 ring-surface"><img src={i.cutout} alt="" className="size-10 object-contain" /></span>)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">{look.items.map((i) => i.title).join(" + ")}</p>
                <p className="line-clamp-2 text-sm leading-snug text-mut">{look.reason}</p>
              </div>
              {data?.more && (
                <button type="button" disabled={asking || busy(look.status)} onClick={() => void call("/habits/morning/next", true)} className="press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-fill px-4 text-sm font-semibold disabled:opacity-40">
                  <Icon name="rotate" className="size-4" /> {t("morning.another")}
                </button>
              )}
            </div>
          )}
          {look?.status === "DELIVERED" && <div className="mt-3 flex justify-center"><WoreIt source="MORNING" id={look.id} /></div>}
          {looks.length > 1 && (
            <div role="tablist" aria-label={t("morning.today")} className="mt-3 flex justify-center gap-1.5">
              {looks.map((l, i) => <button key={l.id} type="button" role="tab" aria-selected={i === at} aria-label={`${i + 1}`} onClick={() => setAt(i)} className={`h-2 rounded-full transition-all ${i === at ? "w-6 bg-fg" : "w-2 bg-fg/25"}`} />)}
            </div>
          )}
        </section>

        {data && (
          <section aria-labelledby="every" className="mt-10">
            <h2 id="every" className="font-display text-[22px] font-bold tracking-[-0.01em]">{t("morning.every")}</h2>
            <div className="mt-3 divide-y divide-line overflow-hidden rounded-[22px] bg-fill">
              <div className="flex items-center gap-3 p-4">
                <Icon name="sunrise" className="size-6 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{t("morning.title")}</p>
                  <p className="text-sm text-mut">{t("morning.sub")}</p>
                </div>
                <ShopperSwitch checked={data.habit.morning} onChange={(v) => void set({ morning: v })} label={t("morning.title")} />
              </div>
              {data.habit.morning && (
                <div className="grid grid-cols-2 gap-3 p-4">
                  <label className="grid gap-1 text-sm font-semibold text-mut">{t("morning.at")}
                    <select value={data.habit.morningHour} onChange={(e) => void set({ morningHour: Number(e.target.value) })} className="min-h-11 rounded-[12px] bg-surface px-3 text-[15px] font-semibold text-txt">
                      {HOURS.map((h) => <option key={h} value={h}>{`${String(h).padStart(2, "0")}:00`}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-mut">{t("morning.town")}
                    <select value={data.habit.place} onChange={(e) => void set({ place: e.target.value })} className="min-h-11 rounded-[12px] bg-surface px-3 text-[15px] font-semibold text-txt">
                      {PLACES.map((p) => <option key={p}>{p}</option>)}
                    </select>
                  </label>
                </div>
              )}
              <div className="flex items-center gap-3 p-4">
                <Icon name="store" className="size-6 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{t("onme.title")}</p>
                  <p className="text-sm text-mut">{t("onme.sub")}</p>
                </div>
                <ShopperSwitch checked={data.habit.dressShop} onChange={(v) => void set({ dressShop: v })} label={t("onme.title")} />
              </div>
            </div>
            <Link href="/diary" className="press mt-3 flex items-center gap-3 rounded-[22px] bg-fill p-4">
              <Icon name="diary" className="size-6 shrink-0 text-accent" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t("diary.title")}</span>
                <span className="block text-sm text-mut">{t("diary.row")}</span>
              </span>
              <Icon name="chevron" className="size-4 shrink-0 text-mut" />
            </Link>
            {data.habit.dressShop && <Button variant="ghost" className="mt-2 w-full" onClick={() => void api("/habits/dress-shop", { method: "POST" }).then(() => setFailed(null), setFailed)}>{t("onme.now")}</Button>}
          </section>
        )}
      </main>
    </Screen>
  );
}
