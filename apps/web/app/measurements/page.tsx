"use client";

import { MEASUREMENT_FIELDS, type Measurements } from "@nyambika/contracts/tailor-data";
import { useEffect, useState } from "react";
import { Button, ErrorNote, Screen, Sheet, TopBar } from "@/components/ui";
import { BodyEditor } from "@/components/body-editor";
import { toast } from "@/components/kit";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { kigaliTime, MEASUREMENT_LABEL, type MeasurementsView } from "@/lib/tailor";
import { Icon } from "@/components/icons";
import { ReturnButton } from "@/components/return-button";
import { returnTarget } from "@/lib/nav";

/** Private measurement profile (FR-SIZE-01/04/08): encrypted, shared only by explicit time-limited choice. */
export default function MeasurementsPage() {
  const { t } = useSession();
  const { data, setData, reload } = useApi<MeasurementsView>("/measurements");
  const [draft, setDraft] = useState<Measurements>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  // Navigation pass: opened from the buy sheet (or a tailor ask) with ?next=: once saved, go back there.
  const [back, setBack] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => setBack(returnTarget()), []);

  useEffect(() => {
    if (data) setDraft(data.profile ?? data.prefill ?? {});
  }, [data]);

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const clean = Object.fromEntries(Object.entries(draft).filter(([, v]) => typeof v === "number" && !Number.isNaN(v)));
      setData(await api<MeasurementsView>("/measurements", { method: "PUT", json: { measurements: clean, consent: true, source: data?.profile ? "MANUAL" : data?.prefill ? "TWIN_ESTIMATE" : "MANUAL" } }));
      setMore(false);
      toast("Saved, encrypted.");
      setSaved(true);
      navigator.vibrate?.(10);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <TopBar back="/mirror" title={t("tailor.measurements")} />
      <main className="mx-auto w-full max-w-[560px] space-y-4 px-4 pb-12 lg:px-0">
        {!data ? (
          <div className="skeleton h-[70dvh] rounded-[28px]" />
        ) : (
          <>
            <BodyEditor key={data.profile ? "mine" : "new"} view={data} onSaved={(v) => { setData(v); setSaved(true); toast("Saved, encrypted."); }} />
            {back && saved && <ReturnButton to={back} auto />}
            {data.profile && <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className="press flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-fill font-semibold"><Icon name="ruler" className="size-5" /> {t("size.tapes")}</button>}
          </>
        )}
        <Sheet open={more} onClose={() => setMore(false)} title={t("size.tapes")}>
          <div className="grid grid-cols-2 gap-3">
            {MEASUREMENT_FIELDS.map((k) => (
              <label key={k} className="block">
                <span className="field-label">{MEASUREMENT_LABEL[k].label}</span>
                <span className="relative block">
                  <input inputMode="decimal" value={draft[k] ?? ""} onChange={(e) => setDraft({ ...draft, [k]: e.target.value === "" ? undefined : Number(e.target.value.replace(",", ".")) })} className="field pr-12 tabular-nums" aria-describedby={`${k}-hint`} />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-mut">cm</span>
                </span>
                <span id={`${k}-hint`} className="mt-1 block text-xs leading-tight text-mut">{MEASUREMENT_LABEL[k].hint}</span>
              </label>
            ))}
          </div>
          <div className="pt-4"><ErrorNote error={err} /><Button className="mt-2 w-full" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</Button></div>
        </Sheet>

        {data && data.shares.length > 0 && (
          <section className="rounded-[22px] bg-fill p-4">
            <p className="mb-2 font-semibold">Shared with tailors</p>
            <ul className="space-y-2">
              {data.shares.map((s) => (
                <li key={s.id} className="flex items-center gap-3 rounded-2xl p-1 text-sm">
                  <span className={`size-2.5 shrink-0 rounded-full ${s.active ? "bg-mint shadow-[0_0_8px_#34d399]" : "bg-white/30"}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{s.page?.name}{s.customOrder ? ` · ${s.customOrder.code}` : ""}</p>
                    <p className="text-xs text-mut">{s.active ? `Until ${kigaliTime(s.expiresAt, { day: "numeric", month: "short" })}` : s.revokedAt ? "Ended" : "Expired"}</p>
                  </div>
                  {s.active && (
                    <button className="min-h-11 rounded-xl px-4 font-semibold" onClick={async () => { await api(`/measurements/shares/${s.id}/revoke`, { method: "POST" }); await reload(); }}>Stop</button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {data?.profile && (
          <button className="min-h-11 w-full text-center text-sm text-mut underline" onClick={async () => { if (confirm("Delete your measurements and end every share?")) { await api("/measurements", { method: "DELETE" }); await reload(); } }}>
            Delete my measurements
          </button>
        )}
      </main>
    </Screen>
  );
}
