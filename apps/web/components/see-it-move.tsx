"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

interface Body { top: number; bottom: number; cx: number; neck_y?: number; hip_y: number; shoulder_w?: number; hip_w: number }

/** Tools on the try-on picture close each other: only one at a time (fit-xray.tsx listens too). */
export const STAGE_TOOL = "stage-tool";
const PERIOD_MS = 3200;
const SWINGS = new Set(["dress", "skirt", "umushanana", "kitenge", "gown", "wrap", "set"]);

/**
 * See it move: the try-on picture itself in motion, made in the browser, no new picture. The body shifts its weight
 * from the hips, a dress or skirt swings a beat behind, the head stays exactly as it is and the feet stay planted.
 * Uses the body found in the picture (apps/api looks/:id/body); lives inside the picture's box, which has its shape.
 */
export function SeeItMove({ src, lookId, category }: { src: string; lookId?: string | null; category: string }) {
  const { t } = useSession();
  const [on, setOn] = useState(false);
  // Another tool has the picture (Fit X-ray): step aside entirely, so nothing sits on its reading.
  const [aside, setAside] = useState(false);
  const [body, setBody] = useState<Body | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!lookId) return;
    let live = true;
    void api<{ body: Body | null }>(`/looks/${lookId}/body`).then((r) => live && setBody(r.body), () => undefined);
    return () => { live = false; };
  }, [lookId]);

  // Another tool opened on the picture: stop moving.
  useEffect(() => {
    const off = (e: Event) => {
      const tool = (e as CustomEvent<string | null>).detail;
      if (tool === "move") return;
      setAside(Boolean(tool));
      if (tool) setOn(false);
    };
    window.addEventListener(STAGE_TOOL, off);
    return () => window.removeEventListener(STAGE_TOOL, off);
  }, []);
  useEffect(() => { setOn(false); }, [src]);

  useEffect(() => {
    if (!on) return;
    const c = canvas.current;
    if (!c) return;
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    let raf = 0;
    let stop = false;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    void img.decode().then(() => {
      if (stop) return;
      const box = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.round(box.width * dpr);
      const H = Math.round(box.height * dpr);
      c.width = W;
      c.height = H;
      const ctx = c.getContext("2d")!;
      const b: Body = body ?? { top: 0.08, bottom: 0.95, cx: 0.5, neck_y: 0.2, hip_y: 0.5, hip_w: 0.2 };
      const kx = img.naturalWidth / W;
      const ky = img.naturalHeight / H;
      const top = b.top * H;
      const neck = (b.neck_y ?? b.top + (b.hip_y - b.top) * 0.33) * H;
      const hip = b.hip_y * H;
      const feet = b.bottom * H;
      const hem = hip + (feet - hip) * 0.45;
      const tall = feet - top;
      const swings = SWINGS.has(category);
      const ampBody = (calm ? 0.004 : 0.009) * tall;
      const ampCloth = swings ? (calm ? 0.006 : 0.016) * tall : 0;
      // Whole rows move: the studio backdrop is even from side to side, so no band edge can cut through a hand.
      const x0 = 0;
      const x1 = W;
      const ramp = (v: number, a: number, z: number) => Math.max(0, Math.min(1, (v - a) / Math.max(1, z - a)));
      const ease = (v: number) => v * v * (3 - 2 * v);
      const STRIP = Math.max(1, Math.round(dpr));
      const t0 = performance.now();
      const frame = (now: number) => {
        if (stop) return;
        const ph = (((now - t0) % PERIOD_MS) / PERIOD_MS) * Math.PI * 2;
        ctx.drawImage(img, 0, 0, W, H);
        for (let y = Math.floor(neck); y < feet; y += STRIP) {
          // Weight shift: nothing at the neck, most at the hips, nothing at the feet.
          const wBody = y < hip ? ease(ramp(y, neck, hip)) : ease(1 - ramp(y, hip, feet));
          // The cloth: from the hips to the hem it swings more, a beat behind; below the hem it settles to nothing at
          // the feet, smoothly, so no row tears away from the next.
          const wCloth = y < hip ? 0 : y < hem ? ease(ramp(y, hip, hem)) : 1 - ease(ramp(y, hem, feet));
          const dx = ampBody * Math.sin(ph) * wBody + ampCloth * Math.sin(ph - 0.9) * wCloth;
          if (Math.abs(dx) < 0.25) continue;
          ctx.drawImage(img, x0 * kx, y * ky, (x1 - x0) * kx, STRIP * ky, x0 + dx, y, x1 - x0, STRIP);
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }, () => setOn(false));
    return () => { stop = true; cancelAnimationFrame(raf); };
  }, [on, src, body, category]);

  function toggle() {
    const next = !on;
    // Stopping hands the picture back (Light test steps aside while it moves).
    window.dispatchEvent(new CustomEvent(STAGE_TOOL, { detail: next ? "move" : null }));
    setOn(next);
  }

  if (aside) return null;
  return (
    <>
      {on && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit]">
          <canvas ref={canvas} aria-label={t("move.label")} role="img" className="size-full" />
          <span className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#1c1714]/55 px-2.5 py-1 text-[11px] font-semibold text-[#fff] backdrop-blur-md">{t("move.label")}</span>
        </div>
      )}
      <button
        type="button"
        aria-pressed={on}
        onClick={toggle}
        className={`press absolute bottom-9 left-3 z-20 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold backdrop-blur-md transition-colors ${on ? "bg-[#fff] text-[#1c1714]" : "bg-[#1c1714]/55 text-[#fff] hover:bg-[#1c1714]/75"}`}
      >
        <Icon name={on ? "pause" : "play"} className="size-[18px]" /> {t("move.button")}
      </button>
    </>
  );
}
