"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/icons";

/** The whole photo at its own shape, as tall as the screen comfortably allows. */
export const TWIN_FRAME = "w-[min(calc(100vw-32px),calc(58dvh*var(--r)))] md:w-[min(40vw,calc(clamp(440px,100dvh-200px,820px)*var(--r)))]";

export interface Picture {
  src: string;
  alt: string;
}

/** How a new picture arrives: unveiled from head to toe (a look just made), slid in, or drifting past (the lookbook). */
export type Arrival = "reveal" | "next" | "back" | "tour";

type Shown = Picture & { ratio: number; by: Arrival | "first" };

/**
 * MyTwin's stage: the shopper's photo at its own shape, in what they are wearing. Swipe for the next look; with
 * `before` set, a line to drag across shows what was underneath. The pictures share one frame (a look is made on the
 * photo itself), so the person lines up throughout. Nothing runs while it stands still.
 */
export function TwinStage({ now, by, before, onSwipe, children, className = "" }: {
  now: Picture;
  by: Arrival;
  /** Set to compare. */
  before: Picture | null;
  onSwipe?: (step: 1 | -1) => void;
  children?: ReactNode;
  className?: string;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [under, setUnder] = useState<Shown | null>(null); // the picture being replaced, until the new one covers it
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(50);
  const top = useRef<Shown | null>(null);
  const { src, alt } = now;
  const how = useRef(by);
  how.current = by;
  useEffect(() => {
    let on = true;
    setFailed(false);
    const img = new Image();
    img.src = src;
    // The last picture stays up until the next one can be painted whole.
    img.decode().then(
      () => {
        if (!on) return;
        const last = top.current;
        // The same look, sharper (its small copy was standing in): no second entrance.
        const same = last?.alt === alt;
        const next: Shown = { src, alt, ratio: img.naturalWidth / img.naturalHeight, by: same ? last.by : last ? how.current : "first" };
        if (!same) setUnder(last);
        top.current = next;
        setShown(next);
      },
      () => on && setFailed(true),
    );
    return () => {
      on = false;
    };
  }, [src, alt]);
  const comparing = Boolean(before);
  useEffect(() => setAt(50), [comparing]);

  // Swipe: the picture leans with the finger, then the next look comes from that side.
  const frame = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; id: number } | null>(null);
  const lean = (x: number, ease: boolean) => {
    const el = frame.current;
    if (!el) return;
    el.style.transition = ease ? "transform 420ms var(--ease-spring)" : "none";
    el.style.transform = x ? `translateX(${x}px) rotate(${x / 90}deg)` : "";
  };
  const down = (e: PointerEvent) => {
    if (!onSwipe || comparing || (e.target as HTMLElement).closest("button, a")) return;
    from.current = { x: e.clientX, id: e.pointerId };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    const dx = e.clientX - f.x;
    if (Math.abs(dx) > 6 && !e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
    lean(Math.max(-70, Math.min(70, dx * 0.4)), false);
  };
  const up = (e: PointerEvent) => {
    const f = from.current;
    from.current = null;
    if (!f) return;
    lean(0, true);
    const dx = e.clientX - f.x;
    if (e.type === "pointerup" && Math.abs(dx) > 44) onSwipe?.(dx < 0 ? 1 : -1);
  };

  const arrive = shown && { reveal: "tw-reveal", tour: "tw-tour", next: "tw-swap [--from:36px]", back: "tw-swap [--from:-36px]", first: "animate-fade" }[shown.by];
  return (
    <div
      data-testid="twin"
      data-state={failed ? "failed" : shown?.src === src ? "ready" : "loading"}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      style={{ aspectRatio: shown?.ratio ?? 2 / 3, ["--r" as string]: shown?.ratio ?? 2 / 3 }}
      className={`relative isolate touch-pan-y select-none overflow-hidden rounded-[28px] bg-fill shadow-e2 ${className}`}
    >
      {failed ? (
        <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center font-semibold">This picture didn&apos;t load</p>
      ) : shown ? (
        <div ref={frame} className="absolute inset-0">
          {under && <img src={under.src} alt="" aria-hidden draggable={false} className="absolute inset-0 size-full object-cover" />}
          <img key={shown.alt} src={shown.src} alt={shown.alt} draggable={false} onAnimationEnd={(e) => e.animationName !== "tw-zoom" && setUnder(null)} className={`absolute inset-0 size-full object-cover ${arrive}`} />
          {under && shown.by === "reveal" && <span key={`beam ${shown.alt}`} aria-hidden className="tw-beam pointer-events-none absolute inset-0" />}
          {before && (
            <>
              <img src={before.src} alt={before.alt} draggable={false} className="absolute inset-0 size-full object-cover" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
              <input
                type="range"
                min={0}
                max={100}
                value={at}
                onChange={(e) => setAt(Number(e.target.value))}
                aria-label="Slide to compare"
                className="peer absolute inset-0 z-10 size-full cursor-ew-resize touch-pan-y appearance-none bg-transparent opacity-0"
              />
              <span aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[#fff] shadow-[0_0_0_1px_rgba(28,23,20,.2)]" style={{ left: `${at}%` }} />
              <span aria-hidden className="pointer-events-none absolute top-[62%] grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#fff] text-[#1c1714] shadow-e2 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gold" style={{ left: `clamp(22px, ${at}%, calc(100% - 22px))` }}>
                <Icon name="swap" className="size-5" />
              </span>
            </>
          )}
        </div>
      ) : (
        <div className="skeleton absolute inset-0" role="status" aria-label="Loading MyTwin" />
      )}
      {children}
    </div>
  );
}

/** Sends a garment from its card to the body on the stage. Purely a flourish: skipped when motion is unwelcome. */
export function flyTo(card: Element | null, stage: Element | null) {
  const img = card?.querySelector("img");
  if (!img || !stage || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const [a, b] = [img.getBoundingClientRect(), stage.getBoundingClientRect()];
  const ghost = img.cloneNode() as HTMLImageElement;
  ghost.removeAttribute("loading");
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.cssText = `position:fixed;z-index:60;pointer-events:none;object-fit:contain;left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;opacity:1`;
  document.body.append(ghost);
  const x = b.left + b.width / 2 - (a.left + a.width / 2);
  const y = b.top + b.height * 0.36 - (a.top + a.height / 2);
  const size = Math.max(0.6, (b.width * 0.5) / a.width);
  ghost.animate(
    [
      { transform: "none", opacity: 1 },
      { transform: `translate(${x * 0.55}px, ${y * 0.55 - 50}px) scale(${(1 + size) / 2}) rotate(-5deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${x}px, ${y}px) scale(${size})`, opacity: 0 },
    ],
    { duration: 760, easing: "cubic-bezier(.3,.7,.2,1)" },
  ).finished.finally(() => ghost.remove());
}

/** The garment being put on, and how far along it is against how long the last one took. Moves once a second. */
export function Making({ usual, cutout, label = "Dressing you" }: { usual: number; cutout: string | null; label?: string }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const left = usual - s;
  return (
    <div role="status" aria-label={label} className="absolute inset-x-3 bottom-3 z-20 flex animate-rise items-center gap-3 rounded-md bg-[#1c1714]/80 p-2.5 text-[#fff]">
      <span aria-hidden className="relative grid size-12 shrink-0 place-items-center">
        <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90">
          <circle cx="24" cy="24" r="22" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" />
          <circle cx="24" cy="24" r="22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - Math.min(97, (100 * s) / usual)} />
        </svg>
        {cutout && <img src={cutout} alt="" className="size-7 object-contain" />}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{label}</span>
      <span aria-hidden className="pr-1 text-sm tabular-nums opacity-80">{left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Soon"}</span>
    </div>
  );
}
