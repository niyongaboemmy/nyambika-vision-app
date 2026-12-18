"use client";

import { useEffect, useState } from "react";
import { Card, Kpi, Note, SButton, Skeleton, Switch } from "@/components/studio";
import { api, rwf } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface Settings { open: boolean; freePerDay: number; priceRwf: number }
type View = Settings & { garments: Partial<Record<"PUBLIC" | "PRIVATE" | "OFF", number>>; sold: number; earnedRwf: number; shares: number; today: number };

const PRICES = [0, 100, 200, 500];

/** Super admin: is trying on open, how many a day are free, and what the next one costs. Free unless set otherwise. */
export function TryOnPanel() {
  const { data, error, reload } = useApi<View>("/admin/tryon");
  const [s, setS] = useState<Settings | null>(null);
  const [note, setNote] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setS({ open: data.open, freePerDay: data.freePerDay, priceRwf: data.priceRwf }); }, [data]);
  if (error) return <Note error={error} />;
  if (!data || !s) return <Skeleton className="h-72" />;
  const changed = s.open !== data.open || s.freePerDay !== data.freePerDay || s.priceRwf !== data.priceRwf;

  async function save() {
    setBusy(true);
    setNote({});
    try {
      await api("/admin/tryon", { method: "PUT", json: s! });
      await reload();
      setNote({ ok: "Saved. It applies to the next try-on." });
    } catch (e) {
      setNote({ error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  const step = "st-press grid size-11 place-items-center rounded-full bg-stone-100 text-xl font-bold text-cocoa disabled:opacity-40";
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Try-ons today" value={data.today} />
        <Kpi label="Public links" value={data.shares} />
        <Kpi label="Paid try-ons" value={data.sold} />
        <Kpi label="Earned" value={rwf(data.earnedRwf)} />
      </div>
      <Card className="max-w-[640px] space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div><h2 className="font-display text-xl font-black text-cocoa">Trying on</h2><p className="text-sm text-cocoa-2">{s.open ? "Open to every shopper" : "Closed for everyone"}</p></div>
          <Switch checked={s.open} ariaLabel="Trying on is open" onChange={(open) => setS({ ...s, open })} />
        </div>
        <fieldset disabled={!s.open} className="space-y-2 disabled:opacity-50">
          <legend className="mb-2 text-sm font-bold text-cocoa">Price of one try-on</legend>
          <div role="radiogroup" aria-label="Price of one try-on" className="flex flex-wrap gap-2">
            {PRICES.map((p) => <button key={p} type="button" role="radio" aria-checked={s.priceRwf === p} onClick={() => setS({ ...s, priceRwf: p })} className={`st-press min-h-11 rounded-full px-5 text-sm font-bold ${s.priceRwf === p ? "bg-cocoa text-white" : "bg-stone-100 text-cocoa"}`}>{p ? rwf(p) : "Free"}</button>)}
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-cocoa-2">Other
              <input type="number" min={0} max={50000} step={50} value={s.priceRwf} onChange={(e) => setS({ ...s, priceRwf: Math.max(0, Math.min(50_000, Math.round(Number(e.target.value) || 0))) })} aria-label="Price in RWF" className="h-11 w-28 rounded-full bg-stone-100 px-4 text-right font-bold tabular-nums text-cocoa" />
            </label>
          </div>
        </fieldset>
        {s.priceRwf > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span><b className="block text-sm text-cocoa">Free each day</b><span className="text-sm text-cocoa-2">Before the price applies, per shopper</span></span>
            <span className="flex items-center gap-3">
              <button type="button" aria-label="One fewer" disabled={s.freePerDay <= 0} onClick={() => setS({ ...s, freePerDay: s.freePerDay - 1 })} className={step}>−</button>
              <output className="min-w-6 text-center font-display text-2xl font-black tabular-nums text-cocoa">{s.freePerDay}</output>
              <button type="button" aria-label="One more" disabled={s.freePerDay >= 50} onClick={() => setS({ ...s, freePerDay: s.freePerDay + 1 })} className={step}>+</button>
            </span>
          </div>
        )}
        <p className="text-sm text-cocoa-2">Makers allow: <b>{data.garments.PUBLIC ?? 0}</b> public, <b>{data.garments.PRIVATE ?? 0}</b> private, <b>{data.garments.OFF ?? 0}</b> off.</p>
        <Note error={note.error ?? null} ok={note.ok ?? null} />
        <SButton disabled={!changed || busy} onClick={() => void save()} className="min-h-12 px-8">{busy ? "Saving…" : "Save"}</SButton>
      </Card>
    </div>
  );
}
