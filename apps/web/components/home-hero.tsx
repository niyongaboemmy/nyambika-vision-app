"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { ShopSearch } from "@/components/shop-search";
import { rwf } from "@/lib/api";
import { useSession } from "@/lib/session";
import { modelPhoto, onWoman, type ShopItem } from "@/lib/shop";
import { gated } from "@/lib/site-chrome";

const EVERY = 5200;
type Who = "all" | "women" | "men";

/**
 * Opens the shop with what Nyambika does: a deck of people, and the one in front gets dressed. Every picture is a real
 * try-on of a garment on sale, on an AI model: their own clothes first, then the garment drops in. Swipe, tap a
 * neighbour, or let it turn; it waits while someone points at it or moves through it with the keyboard.
 */
export function HomeHero({ items: every }: { items: ShopItem[] }) {
  const { me, loading, t } = useSession();
  const [who, setWho] = useState<Who>("all");
  const items = every.filter((i) => who === "all" || onWoman(i.worn) === (who === "women"));
  const [at, setAt] = useState(0);
  const [still, setStill] = useState(false);
  const drag = useRef<number | null>(null);
  const swiped = useRef(false); // the click that ends a swipe is not a tap
  const [peek, setPeek] = useState(false); // held: the person as they were before the garment
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const letGo = () => { if (hold.current) clearTimeout(hold.current); hold.current = null; setPeek(false); };
  const n = items.length;
  const item = items[at % Math.max(1, n)];
  const go = (d: number) => setAt((i) => (i + d + n) % n);

  useEffect(() => {
    if (n < 2 || still || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setTimeout(() => !document.hidden && setAt((i) => (i + 1) % n), EVERY);
    return () => clearTimeout(id);
  }, [n, still, at]);

  const try3d = gated(item?.canTry ? `/mirror/3d?variant=${item.variantId}` : "/mirror/3d", loading || Boolean(me));
  const both = every.some((i) => onWoman(i.worn)) && every.some((i) => !onWoman(i.worn));
  return (
    <section aria-label={t("home.title")} className="lg:grid lg:grid-cols-12 lg:items-center lg:gap-8 lg:pt-6">
      <div className="px-4 lg:col-span-5 lg:px-0 lg:pr-4">
        <h1 className="text-balance pb-3 pt-1 font-display text-[32px] font-black leading-[1.04] tracking-[-0.03em] md:text-[44px] lg:pb-7 lg:text-[64px] lg:leading-[0.98]"><Marked text={t("home.title")} mark={t("home.mark")} /></h1>
        <ShopSearch className="lg:mb-5" />
        <div className="hidden gap-3 lg:flex">
          <Link href={try3d} className="try-cta relative grid min-h-[60px]"><span className="try-cta-face px-7 text-[17px]"><Icon name="sparkle" className="try-cta-spark size-[22px]" /> {t("twin3d.tryIn3d")}</span></Link>
          <Link href="/shop" className="press btn-soft inline-flex min-h-[60px] items-center gap-2 rounded-full px-7 text-[17px] font-semibold">{t("home.all")} <Icon name="chevron" className="size-4" /></Link>
        </div>
        {n > 1 && (
          <div role="group" aria-label={t("home.title")} className="mt-10 hidden gap-2.5 lg:flex">
            {items.slice(0, 7).map((x, i) => (
              <button key={x.variantId} type="button" onClick={() => { setAt(i); setStill(true); }} aria-label={x.title} aria-pressed={i === at % n} className={`press relative h-[76px] w-[58px] overflow-hidden rounded-[16px] bg-fill transition-[transform,box-shadow] duration-300 ${i === at % n ? "-translate-y-1 shadow-e3 ring-2 ring-accent ring-offset-2 ring-offset-surface" : "opacity-80 hover:-translate-y-0.5 hover:opacity-100"}`}>
                <img src={x.worn!} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" />
              </button>
            ))}
          </div>
        )}
      </div>

      {item && (
        <div className="relative pt-4 lg:col-span-7 lg:pt-0" onPointerEnter={(e) => e.pointerType === "mouse" && setStill(true)} onPointerLeave={() => setStill(false)}>
          <span aria-hidden className="deck-glow" style={{ background: item.colours.find((c) => c.id === item.variantId)?.hex }} />
          <div
            role="group" aria-roledescription="carousel" aria-label={t("home.title")} tabIndex={0}
            className="deck rounded-[32px]"
            onFocus={(e) => setStill(e.currentTarget.matches(":focus-visible"))} onBlur={() => setStill(false)}
            onKeyDown={(e) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }}
            onPointerDown={(e) => { drag.current = e.clientX; swiped.current = false; hold.current = setTimeout(() => { setPeek(true); setStill(true); }, 260); }}
            onPointerMove={(e) => { if (drag.current !== null && Math.abs(e.clientX - drag.current) > 10 && hold.current) { clearTimeout(hold.current); hold.current = null; } }}
            onPointerCancel={() => { drag.current = null; letGo(); }}
            onPointerLeave={letGo}
            onContextMenu={(e) => e.preventDefault()}
            onPointerUp={(e) => { const held = peek; letGo(); if (held) { drag.current = null; swiped.current = true; if (e.pointerType !== "mouse") setStill(false); return; } const d = drag.current === null ? 0 : e.clientX - drag.current; drag.current = null; if (Math.abs(d) > 36) { swiped.current = true; go(d < 0 ? 1 : -1); if (e.pointerType !== "mouse") setStill(false); } }}
          >
            {items.map((x, i) => {
              let d = i - (at % n);
              if (d > n / 2) d -= n;
              if (d < -n / 2) d += n;
              if (Math.abs(d) > 2) return null;
              const on = d === 0;
              return (
                <div key={x.variantId} data-at={d} aria-hidden={!on} className={`deck-card${on && peek ? " peek" : ""}`} onClick={() => !on && !swiped.current && go(d)}>
                  <img src={modelPhoto(x.worn!)} alt="" draggable={false} decoding="async" fetchPriority={on ? "high" : "auto"} className="absolute inset-0 size-full object-cover object-top" />
                  <img src={x.worn!} alt={on ? `${x.title}, ${t("home.aiModel")}` : ""} draggable={false} decoding="async" className="deck-worn absolute inset-0 size-full object-cover object-top" />
                  {on && x.cutout && <span aria-hidden className="deck-drop"><img src={x.cutout} alt="" draggable={false} className="size-full object-contain" /></span>}
                  {on && <span aria-hidden className="deck-beam" />}
                  {on && <span aria-hidden className="deck-hold">{t(peek ? "why.before" : "home.hold")}</span>}
                </div>
              );
            })}
            {/* Over the front card: story progress, the AI label, and the piece on frosted glass. No floating shadow. */}
            <div className="deck-front">
              <span aria-hidden className="absolute inset-x-4 top-3 flex gap-1">
                {items.map((x, i) => (
                  <span key={x.variantId} className="relative h-[3px] flex-1 overflow-hidden rounded-full bg-[#fff]/35">
                    {i < at % n && <span className="absolute inset-0 bg-[#fff]" />}
                    {i === at % n && <span key={at} className={`deck-prog absolute inset-0 bg-[#fff] ${still ? "deck-prog-still" : ""}`} style={{ animationDuration: `${EVERY}ms` }} />}
                  </span>
                ))}
              </span>
              <span className="deck-tag absolute right-3 top-6">{t("home.aiModel")}</span>
              <div className="deck-glass absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-[24px] py-2 pl-4 pr-2" onPointerDown={(e) => e.stopPropagation()}>
                <Link href={`/m/${item.maker.handle}/pieces/${item.id}`} className="min-w-0 flex-1 text-[#fff]">
                  <span key={item.id} className="line-clamp-2 animate-fade text-[15px] font-bold leading-tight lg:text-[17px]">{item.title}</span>
                  <span className="block truncate text-sm tabular-nums text-[#fff]/80">{rwf(item.priceRwf)}</span>
                </Link>
                <Link href={try3d} className="press grad-cta inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 font-semibold lg:h-12 lg:gap-2 lg:px-5"><Icon name="sparkle" className="size-[18px]" /> {t("nav.try")}</Link>
              </div>
            </div>
          </div>

          {/* Who: three equal parts, a white pill slides to the chosen one. */}
          {both && (
            <div role="radiogroup" aria-label={t("nav.shop")} className="relative mx-auto mt-5 grid w-[264px] grid-cols-3 rounded-full bg-fill p-1">
              <span aria-hidden className="absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-surface-2 shadow-e1 transition-transform duration-300 ease-[var(--ease-spring)]" style={{ transform: `translateX(${["all", "women", "men"].indexOf(who) * 100}%)` }} />
              {(["all", "women", "men"] as const).map((w) => <button key={w} type="button" role="radio" aria-checked={who === w} onClick={() => { setWho(w); setAt(0); }} className={`press relative min-h-10 rounded-full text-sm font-semibold transition-colors ${who === w ? "text-fg" : "text-fg-muted hover:text-fg"}`}>{t(w === "all" ? "shop.all" : w === "women" ? "home.women" : "home.men")}</button>)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** The title with its key words in the brand gradient, when the translation has them. */
function Marked({ text, mark }: { text: string; mark: string }) {
  const i = mark ? text.indexOf(mark) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<span className="hero-mark">{mark}</span>{text.slice(i + mark.length)}</>;
}
