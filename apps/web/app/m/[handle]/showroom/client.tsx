"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackButton } from "@/components/back-link";
import { Icon } from "@/components/icons";
import { Price } from "@/components/region";
import { rwf } from "@/lib/api";
import type { MakerProduct } from "@/lib/maker";
import type { Commerce } from "@/lib/region";
import { useSession } from "@/lib/session";
import { gated, pieceHref } from "@/lib/site-chrome";

/**
 * A maker's collection as a runway of photographs: one look at a time, full height, worn where there is a picture of
 * it worn. Swipe, use the arrow keys or tap a neighbour; a dot changes the colour on the spot.
 */
export function Runway({ maker, pieces, commerce, start }: { maker: { name: string; handle: string }; pieces: MakerProduct[]; commerce: Commerce | null; start: number }) {
  const { me, loading, t } = useSession();
  const track = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(start);
  const [colour, setColour] = useState<Record<string, string>>({});

  const go = useCallback((i: number, smooth = true) => {
    const el = track.current?.children[i] as HTMLElement | undefined;
    const ul = track.current;
    if (!el || !ul) return;
    const calm = !smooth || matchMedia("(prefers-reduced-motion: reduce)").matches;
    ul.scrollTo({ left: el.offsetLeft - (ul.clientWidth - el.clientWidth) / 2, behavior: calm ? "auto" : "smooth" });
  }, []);
  useEffect(() => go(start, false), [go, start]);
  // The look nearest the middle is the one on show.
  useEffect(() => {
    const ul = track.current;
    if (!ul) return;
    let frame = 0;
    const on = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const mid = ul.scrollLeft + ul.clientWidth / 2;
        const gaps = [...ul.children].map((c) => Math.abs((c as HTMLElement).offsetLeft + (c as HTMLElement).clientWidth / 2 - mid));
        setAt(gaps.indexOf(Math.min(...gaps)));
      });
    };
    ul.addEventListener("scroll", on, { passive: true });
    return () => { ul.removeEventListener("scroll", on); cancelAnimationFrame(frame); };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(Math.min(pieces.length - 1, at + 1));
      if (e.key === "ArrowLeft") go(Math.max(0, at - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [at, go, pieces.length]);

  const piece = pieces[at];
  const shown = (p: MakerProduct) => p.variants.find((v) => v.id === colour[p.id]) ?? p.variants.find((v) => v.demo) ?? p.variants.find((v) => v.image)!;
  const v = shown(piece);
  const minor = commerce?.prices[piece.id];
  return (
    <div className="runway theme-media relative flex h-dvh flex-col overflow-hidden text-[#fff]">
      <header className="z-10 flex items-center gap-3 px-4 pb-2 pt-[max(env(safe-area-inset-top),14px)] lg:px-8 lg:pt-6">
        <BackButton fallback={`/m/${maker.handle}`} className="hit press grid size-10 shrink-0 place-items-center rounded-full bg-white/12 backdrop-blur-md" />
        <h1 className="min-w-0 flex-1 truncate text-center font-display text-lg font-bold lg:text-2xl">{maker.name}</h1>
        <span className="min-w-10 text-right text-sm font-semibold tabular-nums text-white/75">{at + 1} / {pieces.length}</span>
      </header>

      <ul ref={track} aria-label={t("maker.collectionTitle")} className="runway-track no-scrollbar relative flex min-h-0 flex-1 snap-x snap-mandatory items-stretch gap-3 overflow-x-auto py-3 lg:gap-8">
        {pieces.map((p, i) => {
          const s = shown(p);
          const on = i === at;
          return (
            <li key={p.id} aria-current={on || undefined} className={`runway-look relative h-full shrink-0 snap-center overflow-hidden rounded-[28px] bg-[#e4ddd4] ${on ? "is-on" : ""}`}>
              {Math.abs(i - at) < 3 && <img key={s.id} src={s.demo ?? s.image!} alt={on ? `${p.title}, ${s.colourName}` : ""} decoding="async" className={`size-full animate-fade object-cover ${s.demo ? "object-top" : ""}`} />}
              {on ? <Link href={pieceHref(maker.handle, p.id)} aria-label={p.title} className="absolute inset-0" /> : <button type="button" tabIndex={-1} aria-hidden onClick={() => go(i)} className="absolute inset-0" />}
              {on && s.demo && <span className="pointer-events-none absolute left-4 top-4 rounded-full bg-[#1c1714]/55 px-3 py-1 text-xs font-semibold text-[#fff] backdrop-blur-md">{t("home.aiModel")}</span>}
            </li>
          );
        })}
      </ul>

      <footer className="z-10 mx-auto w-full max-w-[640px] px-4 pb-[max(env(safe-area-inset-bottom),18px)] pt-2 lg:pb-8">
        <div className="flex items-end justify-between gap-4">
          <div key={piece.id} className="min-w-0 animate-rise">
            <p className="truncate font-display text-[22px] font-bold leading-tight lg:text-[28px]">{piece.title}</p>
            <p className="text-[15px] tabular-nums text-white/80">{commerce && minor != null ? <Price minor={minor} currency={commerce.currency} approxClassName="text-white/60" /> : rwf(piece.priceRwf)}</p>
          </div>
          <div role="group" aria-label="Colours" className="flex shrink-0 gap-1">
            {piece.variants.filter((x) => x.image).length > 1 && piece.variants.filter((x) => x.image).map((x) => (
              <button key={x.id} type="button" aria-label={x.colourName} aria-pressed={x.id === v.id} onClick={() => setColour((c) => ({ ...c, [piece.id]: x.id }))} className="press grid size-11 place-items-center rounded-full">
                <span className={`size-7 rounded-full ring-1 ring-white/30 ${x.id === v.id ? "outline outline-2 outline-offset-[3px] outline-white" : ""}`} style={{ background: x.colourHex }} />
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          {piece.readiness === "READY" && v.cutout && <Link href={gated(`/mirror/3d?variant=${v.id}`, loading || Boolean(me))} className="try-cta relative grid min-h-[56px] flex-1"><span className="try-cta-face px-6 text-[17px]"><Icon name="sparkle" className="try-cta-spark size-5" /> {t("twin3d.tryIn3d")}</span></Link>}
          <Link href={pieceHref(maker.handle, piece.id)} className="press inline-flex min-h-[56px] flex-1 items-center justify-center rounded-full bg-[#fff] px-6 text-[17px] font-semibold text-[#1c1714]">{t("lib.buy")}</Link>
        </div>
      </footer>
    </div>
  );
}
