"use client";

import { useEffect, useState } from "react";
import { BodyEditor, usePerson } from "@/components/body-editor";
import { Button, ErrorNote, Sheet, Skel } from "@/components/ui";
import { VirtualPerson } from "@/components/virtual-person";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { MeasurementsView } from "@/lib/tailor";
import type { BodyCm } from "@/lib/virtual-person";

type Area = "bustCm" | "waistCm" | "hipsCm";
interface Fits {
  recommendation: { size: string } | null;
  body?: BodyCm;
  chart?: "MAKER" | "USUAL";
  fits?: { size: string; areas: { key: Area; offCm: number }[] }[];
}
const NAME = { bustCm: "size.bust", waistCm: "size.waist", hipsCm: "size.hips" } as const;

/**
 * How each size of a garment sits on this shopper, as a picture: their measurements on a virtual person, and a marker
 * per place between tight and loose. Without measurements it asks for them here, with no page to leave.
 */
export function SizeFit({ productId, variantId, size, gender, onPick, onClose }: { productId: string; variantId: string; size: string | null; gender: string; onPick: (size: string) => void; onClose: () => void }) {
  const { t } = useSession();
  const [who] = usePerson(gender);
  const [data, setData] = useState<Fits | null>(null);
  const [edit, setEdit] = useState<MeasurementsView | null>(null);
  const [at, setAt] = useState(size);
  const [error, setError] = useState<unknown>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let on = true;
    void (async () => {
      const r = await api<Fits>(`/size/recommend?productId=${productId}&variantId=${variantId}`);
      if (!on) return;
      setData(r);
      if (!r.fits?.length) return setEdit(await api<MeasurementsView>("/measurements"));
      setAt((s) => (turn === 0 && s && r.fits!.some((f) => f.size === s) ? s : (r.recommendation?.size ?? r.fits![0].size)));
    })().catch((e) => on && setError(e));
    return () => void (on = false);
  }, [productId, variantId, turn]);

  const now = data?.fits?.find((f) => f.size === at);
  return (
    <Sheet open onClose={onClose} title={t(edit ? "size.mine" : "size.how")}>
      <ErrorNote error={error} />
      {edit ? (
        <BodyEditor view={edit} onSaved={() => { setEdit(null); setTurn((n) => n + 1); }} />
      ) : data?.fits?.length && data.body && now ? (
        <div className="space-y-5 pb-1">
          <div className="relative">
            <VirtualPerson who={who} m={data.body} gender={gender} className="h-[min(38dvh,340px)] rounded-[22px]" />
            <p key={at} aria-live="polite" className="absolute left-4 top-3 animate-pop font-display text-[52px] font-bold leading-none tracking-[-0.04em] text-[#1c1714]">{at}</p>
          </div>
          <div role="radiogroup" aria-label={t("shop.size")} className="flex flex-wrap justify-center gap-2">
            {data.fits.map((f) => (
              <button key={f.size} type="button" role="radio" aria-checked={f.size === at} onClick={() => setAt(f.size)} className={`press relative min-h-11 min-w-12 rounded-full px-4 text-[15px] font-semibold ${f.size === at ? "bg-fg text-surface" : "bg-fill"}`}>
                {f.size}
                {f.size === data.recommendation?.size && <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-[#2e7d4f] ring-2 ring-[var(--sheet-bg)]"><span className="sr-only">{t("shop.best")}</span></span>}
              </button>
            ))}
          </div>
          <ul className="space-y-4">
            {now.areas.map(({ key, offCm }) => {
              const off = Math.max(-12, Math.min(12, offCm));
              const tone = offCm === 0 ? "#2e7d4f" : offCm > 0 ? "#c0392b" : "#b7791f";
              return (
                <li key={key}>
                  <p className="flex justify-between text-[15px]"><span>{t(NAME[key])}</span><b className="font-semibold tabular-nums">{offCm === 0 ? t("size.fits") : t(offCm > 0 ? "size.tight" : "size.roomy").replace("{n}", String(Math.abs(offCm)))}</b></p>
                  <span aria-hidden className="relative mt-2 block h-2 rounded-full bg-fill-2">
                    <span className="absolute inset-y-0 left-[38%] right-[38%] rounded-full bg-[#2e7d4f]/35" />
                    <span className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-[var(--sheet-bg)] transition-[left,background-color] duration-500 motion-reduce:transition-none" style={{ left: `${50 - Math.sign(off) * (off === 0 ? 0 : 14 + (Math.abs(off) / 12) * 32)}%`, background: tone }} />
                  </span>
                </li>
              );
            })}
          </ul>
          {data.chart === "USUAL" && <p className="text-[13px] text-mut">{t("size.usual")}</p>}
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <Button variant="glass" onClick={() => void api<MeasurementsView>("/measurements").then(setEdit, setError)}>{t("size.change")}</Button>
            <Button onClick={() => { onPick(at!); onClose(); }}>{t("size.choose").replace("{s}", at!)}</Button>
          </div>
        </div>
      ) : !error && <div className="space-y-4"><Skel className="h-[38dvh] rounded-[22px]!" /><Skel className="h-11 rounded-full!" /></div>}
    </Sheet>
  );
}
