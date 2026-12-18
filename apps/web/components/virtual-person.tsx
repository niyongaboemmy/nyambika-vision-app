"use client";

import { MEASUREMENT_LIMITS } from "@nyambika/contracts/tailor-data";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { drawPerson, ease, edge, lookOf, FRAME, people, picture, TAPE_ROW, type BodyCm, type People } from "@/lib/virtual-person";

/** Tallest the stage can hold, in cm; the marks on the wall go up to it. */
const TOP = 215;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export type Tape = keyof typeof TAPE_ROW;
const TAPES = Object.keys(TAPE_ROW) as Tape[];
/** How far the arm stands out from the body, in frame pixels. */
const ARM = 95;
/** Centimetres of tape for each pixel the knob moves. */
const PER_PX = 0.35;
const LIMIT: Record<Tape | "heightCm", [number, number]> = { heightCm: [140, 210], bustCm: [60, 150], waistCm: [55, 150], hipsCm: [65, 160] };
const fit = (k: Tape | "heightCm", v: number) => Math.round(Math.min(LIMIT[k][1], Math.max(Math.max(LIMIT[k][0], MEASUREMENT_LIMITS[k][0]), v)));

/**
 * A realistic virtual person who changes as the measurements do: wider, slimmer, taller, against marks on the wall.
 * Moves towards a new shape over a few frames; nothing runs while it stands still. With `onShape`, the body itself
 * is the control: pull the shoulders, chest, waist or hips sideways, or the height line up and down.
 */
export function VirtualPerson({ who, m, gender, tape, onShape, labels, hint, className = "" }: {
  who: string;
  m: BodyCm;
  gender: string;
  tape?: Tape | "heightCm" | null;
  onShape?: (m: BodyCm, k: Tape | "heightCm" | null) => void;
  labels?: Record<Tape | "heightCm", string>;
  /** Shown once, until the body is first pulled. */
  hint?: string;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState<People | null>(null);
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [held, setHeld] = useState<Tape | "heightCm" | null>(null);
  const [used, setUsed] = useState(true);
  const shape = useRef(m);
  // The picture drawn last, so a change of build dissolves from one real picture to the next.
  const last = useRef<{ img: HTMLImageElement; e: ReturnType<typeof ease>; build: string } | null>(null);
  const fade = useRef<{ img: HTMLImageElement; e: ReturnType<typeof ease>; t0: number } | null>(null);
  useEffect(() => void people().then(setAll, () => setFailed(true)), []);
  useEffect(() => setUsed(localStorage.getItem("nyambika-shaped") === "1"), []);
  const { heightCm, bustCm, waistCm, hipsCm, shoulderCm, inseamCm } = m;
  useEffect(() => {
    if (!all) return;
    let frame = 0;
    let on = true;
    const goal: BodyCm = { heightCm, bustCm, waistCm, hipsCm, shoulderCm, inseamCm };
    const tick = async () => {
      const s = shape.current;
      const next: BodyCm = { ...s };
      let far = false;
      for (const k of Object.keys(goal) as (keyof BodyCm)[]) {
        const to = goal[k];
        if (to === undefined) { next[k] = undefined as never; continue; }
        const from = s[k] ?? to;
        const gap = to - from;
        next[k] = Math.abs(gap) < 0.3 || still() ? to : from + gap * 0.28;
        far ||= next[k] !== to;
      }
      const look = lookOf(all, who, next, gender);
      const img = await picture(who, look.key).catch(() => null);
      const el = canvas.current;
      if (!on || !el) return;
      if (!img) return setFailed(true);
      shape.current = next;
      const e = ease(all, who, look, next, gender);
      const key = `${who}-${look.key}`;
      const now = performance.now();
      if (last.current && last.current.build !== key && !still()) fade.current = { img: last.current.img, e: last.current.e, t0: now };
      last.current = { img, e, build: key };
      const ctx = el.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.clearRect(0, 0, el.width, el.height);
      const k = el.width / FRAME.w;
      const f = fade.current;
      const t = f ? Math.min(1, (now - f.t0) / 320) : 1;
      if (f && t < 1) {
        ctx.globalAlpha = 1 - t;
        drawPerson(ctx, f.img, f.e, k);
        ctx.globalAlpha = t;
      }
      drawPerson(ctx, img, e, k);
      ctx.globalAlpha = 1;
      if (t >= 1) fade.current = null;
      el.style.transform = `scale(${next.heightCm / TOP})`;
      setDrawn(true);
      if (far || fade.current) frame = requestAnimationFrame(() => void tick());
    };
    void tick();
    return () => {
      on = false;
      cancelAnimationFrame(frame);
    };
  }, [all, who, gender, heightCm, bustCm, waistCm, hipsCm, shoulderCm, inseamCm]);

  const floor = (1 - FRAME.feet / FRAME.h) * 100;
  const up = (cm: number) => `${floor + (cm / TOP) * (FRAME.tall / FRAME.h) * 100}%`;
  // Where each handle sits: the edge of the body at its row, as the goal shape draws it.
  const marks = useMemo(() => {
    if (!all) return null;
    const e = ease(all, who, lookOf(all, who, m, gender), m, gender);
    const k = m.heightCm / TOP;
    const rows = TAPES.map((t) => [t, edge(e, TAPE_ROW[t])] as const);
    // The knobs stand in a column clear of the arms; a short line leads each to the body.
    const rail = 50 + ((Math.max(...rows.map(([, r]) => r.half)) + ARM) / FRAME.w) * 100 * k;
    return Object.fromEntries(rows.map(([t, { half, at }]) => [t, { x: 50 + (half / FRAME.w) * 100 * k, rail, y: m.heightCm * (1 - at) }])) as Record<Tape, { x: number; rail: number; y: number }>;
  }, [all, who, m, gender]);
  const showTape = held ?? tape ?? null;

  const drag = useRef<{ k: Tape | "heightCm"; x: number; cm: number } | null>(null);
  const done = () => {
    if (!used) { localStorage.setItem("nyambika-shaped", "1"); setUsed(true); }
  };
  const grab = (k: Tape | "heightCm") => (e: PointerEvent<HTMLElement>) => {
    if (!onShape || !marks) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { k, x: e.clientX, cm: k === "heightCm" ? m.heightCm : m[k] };
    setHeld(k);
    onShape(m, k);
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || !onShape) return;
    if (d.k === "heightCm") {
      const r = box.current!.getBoundingClientRect();
      const cm = ((r.bottom - e.clientY) / r.height * 100 - floor) / ((FRAME.tall / FRAME.h) * 100) * TOP;
      return onShape({ ...m, heightCm: fit("heightCm", cm) }, d.k);
    }
    onShape({ ...m, [d.k]: fit(d.k, d.cm + (e.clientX - d.x) * PER_PX) }, d.k);
  };
  const drop = () => {
    if (!drag.current) return;
    drag.current = null;
    setHeld(null);
    onShape?.(m, null);
    done();
  };
  const key = (k: Tape | "heightCm") => (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (!by || !onShape) return;
    e.preventDefault();
    const now = k === "heightCm" ? m.heightCm : m[k];
    onShape({ ...m, [k]: fit(k, now + by) }, k);
    done();
  };
  const value = (k: Tape | "heightCm") => Math.round(k === "heightCm" ? m.heightCm : m[k]);

  return (
    <div role="group" aria-label={`Virtual person, ${Math.round(heightCm)} cm`} data-state={drawn ? "ready" : failed ? "failed" : "loading"} className={`studio-wall relative isolate touch-pan-y overflow-hidden ${className}`}>
      {[150, 160, 170, 180, 190, 200].map((cm) => (
        <span key={cm} aria-hidden className="absolute right-3 flex translate-y-1/2 items-center gap-1.5 text-[11px] tabular-nums text-[#1c1714]/55" style={{ bottom: up(cm) }}>{cm}<span className="h-px w-3 bg-current" /></span>
      ))}
      <span aria-hidden className={`absolute inset-x-0 border-t border-dashed transition-[bottom,border-color] duration-200 ${held === "heightCm" ? "border-[#c0562b] border-t-2" : "border-[#c0562b]/80"}`} style={{ bottom: up(heightCm) }} />
      <span aria-hidden className="absolute left-1/2 aspect-[7/1] h-[4%] -translate-x-1/2 rounded-[50%] bg-[#2e221a]/45 blur-md" style={{ bottom: `${floor - 2.6}%` }} />
      <div className="absolute inset-0 grid place-items-center">
        <div ref={box} className="relative h-full [container-type:inline-size] [--box-w:100cqw]" style={{ aspectRatio: FRAME.w / FRAME.h }}>
          <canvas ref={canvas} width={FRAME.w} height={FRAME.h} className={`absolute inset-0 size-full transition-opacity duration-500 ${drawn ? "" : "opacity-0"}`} style={{ transformOrigin: `50% ${100 - floor}%` }} />
          {showTape && showTape !== "heightCm" && drawn && marks && (
            <span aria-hidden className="pointer-events-none absolute h-3 -translate-y-1/2 rounded-[50%] border-b-[3px] border-[#c0562b] transition-[left,right,bottom] duration-150" style={{ bottom: up(marks[showTape].y), left: `${100 - marks[showTape].x - 2}%`, right: `${100 - marks[showTape].x - 2}%` }} />
          )}
          {onShape && drawn && marks && TAPES.map((t) => (
            <button
              key={t}
              type="button"
              role="slider"
              aria-label={labels?.[t] ?? t}
              aria-valuenow={value(t)}
              aria-valuetext={`${value(t)} cm`}
              aria-valuemin={LIMIT[t][0]}
              aria-valuemax={LIMIT[t][1]}
              onPointerDown={grab(t)}
              onPointerMove={move}
              onPointerUp={drop}
              onPointerCancel={drop}
              onKeyDown={key(t)}
              onFocus={() => setHeld(t)}
              onBlur={() => setHeld(null)}
              className={`shape-knob absolute z-10 grid -translate-x-1/2 translate-y-1/2 cursor-ew-resize touch-none place-items-center ${held === t ? "is-held" : ""} ${used ? "" : "is-new"}`}
              style={{ left: `${marks[t].rail}%`, bottom: up(marks[t].y) }}
            >
              <span aria-hidden className="shape-knob-lead" style={{ width: `calc(${((marks[t].rail - marks[t].x) / 100)} * var(--box-w))` }} />
              <span aria-hidden className="shape-knob-dot"><svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 5 2 8l3 3M11 5l3 3-3 3" /></svg></span>
              {held === t && <span aria-hidden className="shape-knob-tip">{labels?.[t]} <b>{value(t)}</b></span>}
            </button>
          ))}
        </div>
      </div>
      {onShape && drawn && (
        <button
          type="button"
          role="slider"
          aria-label={labels?.heightCm ?? "Height"}
          aria-valuenow={value("heightCm")}
          aria-valuetext={`${value("heightCm")} cm`}
          aria-valuemin={LIMIT.heightCm[0]}
          aria-valuemax={LIMIT.heightCm[1]}
          onPointerDown={grab("heightCm")}
          onPointerMove={move}
          onPointerUp={drop}
          onPointerCancel={drop}
          onKeyDown={key("heightCm")}
          onFocus={() => setHeld("heightCm")}
          onBlur={() => setHeld(null)}
          className={`shape-knob shape-knob-tall absolute left-4 z-10 grid translate-y-1/2 cursor-ns-resize touch-none place-items-center ${held === "heightCm" ? "is-held" : ""}`}
          style={{ bottom: up(heightCm) }}
        >
          <span aria-hidden className="shape-knob-dot"><svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 5l3-3 3 3M5 11l3 3 3-3" /></svg></span>
          <span aria-hidden className="shape-knob-tip shape-knob-tip-on">{value("heightCm")} cm</span>
        </button>
      )}
      {onShape && hint && drawn && !used && (
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto flex w-fit animate-rise items-center gap-1.5 rounded-full bg-[#1c1714]/80 px-3 py-1.5 text-xs font-semibold text-[#fff]">
          <svg viewBox="0 0 20 20" className="shape-hand size-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M7 10V4.5a1.5 1.5 0 0 1 3 0V9m0-1.5a1.5 1.5 0 0 1 3 0V10m0-1a1.5 1.5 0 0 1 3 0v3.5A5.5 5.5 0 0 1 10.5 18H10a5 5 0 0 1-4.2-2.3L3.6 12.4a1.5 1.5 0 0 1 2.4-1.8L7 12" /></svg>
          {hint}
        </span>
      )}
      {failed && <p role="alert" className="absolute inset-0 grid place-items-center p-4 text-center text-sm font-semibold text-[#1c1714]">The virtual person didn&apos;t load</p>}
    </div>
  );
}
