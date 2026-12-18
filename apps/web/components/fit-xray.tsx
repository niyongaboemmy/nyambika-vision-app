"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { withReturn } from "@/lib/nav";
import { useSession } from "@/lib/session";

type Area = "bustCm" | "waistCm" | "hipsCm";
interface Body { top: number; bottom: number; cx: number; chest_y: number; waist_y: number; hip_y: number; chest_w: number; waist_w: number; hip_w: number }
interface Fits {
  recommendation: { size: string } | null;
  sizes: string[];
  fits?: { size: string; areas: { key: Area; offCm: number }[] }[];
}
const ZONE: Record<Area, { y: keyof Body; w: keyof Body; name: "size.bust" | "size.waist" | "size.hips" }> = {
  bustCm: { y: "chest_y", w: "chest_w", name: "size.bust" },
  waistCm: { y: "waist_y", w: "waist_w", name: "size.waist" },
  hipsCm: { y: "hip_y", w: "hip_w", name: "size.hips" },
};
const ORDER = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
/** Within this many cm either way, a place counts as fitting: none, the same as the size sheet (size-fit.tsx). */
const EASY = 0;

/**
 * Fit X-ray: hold the try-on picture (or tap "Fit") and the body lights up where this size will be snug, right or roomy,
 * from the shopper's measurements against the maker's size chart (apps/api size/recommend), placed on the body found in
 * the picture (apps/api looks/:id/body). Lives inside the picture's box, which must have the picture's own shape.
 */
export function FitXray({ lookId, productId, variantId, size, onMeasure }: {
  lookId: string;
  productId: string;
  variantId: string;
  /** The size chosen on the page; the recommended one when none is. */
  size: string | null;
  /** No measurements yet: open the place to add them. */
  onMeasure?: () => void;
}) {
  const { t } = useSession();
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState(false);
  const [data, setData] = useState<{ body: Body | null; fits: Fits } | null>(null);
  const [failed, setFailed] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);

  // Read once the picture is there; the body is measured once per look and kept.
  useEffect(() => {
    let live = true;
    setData(null);
    setFailed(false);
    void Promise.all([
      api<{ body: Body | null }>(`/looks/${lookId}/body`).then((r) => r.body, () => null),
      api<Fits>(`/size/recommend?productId=${productId}&variantId=${variantId}`),
    ]).then(([body, fits]) => live && setData({ body, fits }), () => live && setFailed(true));
    return () => { live = false; };
  }, [lookId, productId, variantId]);

  // Say when the picture is ours and when it is free again (See it move steps aside meanwhile).
  const told = useRef(false);
  useEffect(() => {
    if (!open && !told.current) return;
    told.current = open;
    window.dispatchEvent(new CustomEvent("stage-tool", { detail: open ? "xray" : null }));
  }, [open]);

  // Another tool opened on the picture (See it move): close.
  useEffect(() => {
    const off = (e: Event) => { const tool = (e as CustomEvent<string | null>).detail; if (tool && tool !== "xray") setOpen(false); };
    window.addEventListener("stage-tool", off);
    return () => window.removeEventListener("stage-tool", off);
  }, []);

  // Hold anywhere on the picture to see through it; let go to put it back.
  useEffect(() => {
    const box = anchor.current?.parentElement;
    if (!box) return;
    let timer = 0;
    let from: [number, number] | null = null;
    let holding = false;
    box.style.setProperty("-webkit-touch-callout", "none"); // no "save image" menu on a long press
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button,a,[role=slider]") || e.button > 0) return;
      from = [e.clientX, e.clientY];
      timer = window.setTimeout(() => { holding = true; setHeld(true); navigator.vibrate?.(6); }, 380);
    };
    const move = (e: PointerEvent) => { if (from && !holding && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) { clearTimeout(timer); from = null; } };
    const up = () => { clearTimeout(timer); from = null; holding = false; setHeld(false); };
    const menu = (e: Event) => { if (from || holding) e.preventDefault(); };
    box.addEventListener("pointerdown", down);
    box.addEventListener("pointermove", move);
    box.addEventListener("contextmenu", menu);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      clearTimeout(timer);
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("pointermove", move);
      box.removeEventListener("contextmenu", menu);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  const showing = open || held;
  const rec = data?.fits.recommendation?.size ?? null;
  const at = size && data?.fits.fits?.some((f) => f.size === size) ? size : rec;
  const now = data?.fits.fits?.find((f) => f.size === at);
  const sizes = [...(data?.fits.sizes ?? [])].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const looser = rec ? sizes[sizes.indexOf(rec) + 1] : undefined;
  const body = data?.body;
  const ready = Boolean(body && now);

  return (
    <>
      <span ref={anchor} hidden />
      {showing && (
        <div aria-hidden={!ready} className="xray pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit]">
          <span className="xray-dim absolute inset-0" />
          {ready && body && now && (
            <>
              <span className="xray-scan absolute inset-x-0" style={{ ["--from" as string]: `${body.top * 100}%`, ["--to" as string]: `${body.hip_y * 100 + 6}%` }} />
              {now.areas.map(({ key, offCm }, i) => {
                const z = ZONE[key];
                const tone = Math.abs(offCm) <= EASY ? "fit" : offCm > 0 ? "snug" : "roomy";
                const w = Math.max(0.12, body[z.w] * 1.35);
                return (
                  <span key={key} className="absolute inset-x-0" style={{ top: `${body[z.y] * 100}%`, ["--i" as string]: i }}>
                    <span className={`xray-glow xray-${tone} absolute -translate-x-1/2 -translate-y-1/2`} style={{ left: `${body.cx * 100}%`, width: `${w * 100}%`, ["--k" as string]: Math.min(1, 0.55 + Math.abs(offCm) / 10) }} />
                    <span className={`xray-tag xray-${tone} absolute -translate-y-1/2 whitespace-nowrap`} style={{ right: "3%" }}>
                      <b>{t(z.name)}</b> {Math.abs(offCm) <= EASY ? t("size.fits") : t(offCm > 0 ? "xray.snug" : "xray.roomy").replace("{n}", String(Math.abs(offCm)))}
                    </span>
                  </span>
                );
              })}
              <p className="xray-sum absolute bottom-9 left-3 max-w-[calc(100%-112px)]">
                <b>{t("xray.fitsYou").replace("{s}", rec ?? at ?? "")}</b>
                {looser && <span> · {t("xray.looser").replace("{s}", looser)}</span>}
                {at && rec && at !== rec && <span className="block text-[12px] font-medium opacity-80">{t("xray.showing").replace("{s}", at)}</span>}
              </p>
            </>
          )}
          {data && !ready && (
            <p className="xray-sum pointer-events-auto absolute inset-x-3 top-1/2 mx-auto w-fit -translate-y-1/2 text-center">
              {data.fits.fits?.length ? t("xray.noBody") : onMeasure ? (
                <button type="button" onClick={() => { setOpen(false); onMeasure(); }} className="font-semibold underline underline-offset-2">{t("xray.measure")}</button>
              ) : (
                <Link href={withReturn("/measurements")} className="font-semibold underline underline-offset-2">{t("xray.measure")}</Link>
              )}
            </p>
          )}
          {!data && !failed && <span className="xray-scan xray-wait absolute inset-x-0" style={{ ["--from" as string]: "8%", ["--to" as string]: "70%" }} />}
        </div>
      )}
      <button
        type="button"
        aria-pressed={open}
        aria-label={t("xray.label")}
        title={t("xray.hold")}
        disabled={failed}
        onClick={() => setOpen(!open)}
        className={`press absolute bottom-9 right-3 z-20 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold backdrop-blur-md transition-colors disabled:hidden ${open ? "bg-[#fff] text-[#1c1714]" : "bg-[#1c1714]/55 text-[#fff] hover:bg-[#1c1714]/75"}`}
      >
        <Icon name="ruler" className="size-[18px]" /> {t("xray.button")}
      </button>
    </>
  );
}
