"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { OCCASIONS, occasionHref } from "@/lib/occasions";
import { useSession } from "@/lib/session";
import { modelPhoto, onWoman, type ShopItem } from "@/lib/shop";
import { gated } from "@/lib/site-chrome";

/**
 * Why people try clothes on, beyond buying: four cards, each one tap from the thing it does. Pictures move by
 * themselves until touched, and stand still for anyone who asks for less motion.
 */
export function HomeWhy({ items }: { items: ShopItem[] }) {
  const { t } = useSession();
  const women = items.filter((i) => onWoman(i.worn));
  const buy = items[0];
  // A different piece on each card, so four cards show four things.
  const rest = (xs: ShopItem[], ...not: (ShopItem | undefined)[]) => xs.filter((i) => !not.includes(i));
  const dressy = rest(women, buy).find((i) => i.kind === "dresses") ?? rest(women, buy)[0] ?? buy;
  const others = rest(women, buy, dressy);
  const pair = others.length > 1 ? [others[0], others[1]] : women.length > 1 ? [women[0], women[1]] : [items[0], items[1]];
  const made = rest(items, buy, dressy, ...pair).find((i) => i.cutout) ?? items.find((i) => i.cutout && i !== buy) ?? buy;
  if (!buy?.worn) return null;
  return (
    <section aria-labelledby="why" className="pt-10 lg:pt-20">
      <h2 id="why" className="px-4 pb-4 font-display text-[22px] font-bold tracking-[-0.02em] lg:px-0 lg:pb-6 lg:text-[32px]">{t("home.why")}</h2>
      <ul className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 lg:grid lg:grid-cols-4 lg:gap-5 lg:overflow-visible lg:px-0">
        <Card title={t("why.buy")} sub={t("why.buySub")} href={`/m/${buy.maker.handle}/pieces/${buy.id}`}>
          <Compare before={modelPhoto(buy.worn)} after={buy.worn} label={`${buy.title}: ${t("why.buySub")}`} />
        </Card>
        <Card title={t("why.occasion")} sub={t("why.occasionSub")} href="/muse">
          <Occasions photo={dressy?.worn ?? buy.worn} />
        </Card>
        {pair[1]?.worn && (
          <Card title={t("why.friends")} sub={t("why.friendsSub")} href="/looks" gate>
            <Vote a={pair[0].worn!} b={pair[1].worn!} />
          </Card>
        )}
        {made?.cutout && made.worn && (
          <Card title={t("why.made")} sub={t("why.madeSub")} href="/makers?type=TAILOR">
            <Made cutout={made.cutout} worn={made.worn} />
          </Card>
        )}
      </ul>
    </section>
  );
}

function Card({ title, sub, href, gate, children }: { title: string; sub: string; href: string; gate?: boolean; children: React.ReactNode }) {
  const { me, loading } = useSession();
  return (
    <li className="w-[78%] shrink-0 snap-center sm:w-[46%] lg:w-auto">
      <div className="relative aspect-[3/4] overflow-hidden rounded-[28px] bg-fill">{children}</div>
      <Link href={gate ? gated(href, loading || Boolean(me)) : href} className="press group mt-3 flex items-center justify-between gap-3 rounded-2xl px-1">
        <span className="min-w-0">
          <span className="block text-[17px] font-bold leading-tight">{title}</span>
          <span className="block truncate text-sm text-fg-muted">{sub}</span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-fill transition-colors group-hover:bg-fill-2"><Icon name="chevron" className="size-4" /></span>
      </Link>
    </li>
  );
}

const still = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Before and after, one picture over the other: it sweeps by itself until someone drags it or uses the arrow keys. */
function Compare({ before, after, label }: { before: string; after: string; label: string }) {
  const { t } = useSession();
  const [x, setX] = useState(50);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (held || still()) return;
    let id = 0;
    const t0 = performance.now();
    const step = (now: number) => { setX(50 + 34 * Math.sin((now - t0) / 1400)); id = requestAnimationFrame(step); };
    // Only while it can be seen: a sweep off screen is battery for nothing.
    const io = new IntersectionObserver(([e]) => { cancelAnimationFrame(id); if (e.isIntersecting) id = requestAnimationFrame(step); });
    if (box.current) io.observe(box.current);
    return () => { io.disconnect(); cancelAnimationFrame(id); };
  }, [held]);
  const at = (clientX: number) => { const r = box.current!.getBoundingClientRect(); setX(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100))); };
  return (
    <div
      ref={box}
      role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x)} aria-valuetext={`${Math.round(x)}%`}
      className="absolute inset-0 cursor-ew-resize touch-pan-y select-none outline-offset-[-4px]"
      onPointerDown={(e) => { setHeld(true); e.currentTarget.setPointerCapture(e.pointerId); at(e.clientX); }}
      onPointerMove={(e) => e.buttons && at(e.clientX)}
      onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setHeld(true); setX((v) => Math.min(100, Math.max(0, v + (e.key === "ArrowLeft" ? -5 : 5)))); } }}
    >
      <img src={before} alt="" draggable={false} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover object-top" />
      <img src={after} alt="" draggable={false} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover object-top" style={{ clipPath: `inset(0 0 0 ${x}%)` }} />
      <span aria-hidden className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[#fff] shadow-[0_0_12px_rgb(0_0_0/0.35)]" style={{ left: `${x}%` }}>
        <span className="absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#fff] text-[#1c1714] shadow-e3"><svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 7-5 5 5 5M15 7l5 5-5 5" /></svg></span>
      </span>
      <span aria-hidden className="why-tag left-3">{t("why.before")}</span>
      <span aria-hidden className="why-tag right-3">{t("why.after")}</span>
    </div>
  );
}

/** A dressed person with the occasions over them; one lights up at a time, each opens the assistant with it. */
function Occasions({ photo }: { photo: string }) {
  const { t } = useSession();
  return (
    <>
      <img src={photo} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover object-top" />
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/70 to-transparent" />
      <div className="absolute inset-x-3 bottom-3 flex flex-wrap gap-1.5">
        {OCCASIONS.map((k, i) => (
          <Link key={k} href={occasionHref(t(k))} className="why-occ press" style={{ animationDelay: `${i * 1.2}s` }}>{t(k)}</Link>
        ))}
      </div>
    </>
  );
}

/** Two looks and the votes coming in: the leading one fills in the brand colour, the other in frosted white. */
function Vote({ a, b }: { a: string; b: string }) {
  return (
    <div className="absolute inset-0 grid grid-cols-2 gap-1">
      {([[a, 68, "why-vote-a"], [b, 32, "why-vote-b"]] as const).map(([src, n, cls]) => {
        const lead = n > 50;
        return (
          <span key={src} className="relative overflow-hidden">
            <img src={src} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover object-top" />
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/55 to-transparent" />
            <span aria-hidden className="why-poll absolute inset-x-2 bottom-2 h-9 overflow-hidden rounded-full">
              <span className={`why-bar ${cls} absolute inset-y-0 left-0 rounded-full ${lead ? "why-bar-lead" : "bg-[#fff]/30"}`} style={{ "--n": `${n}%` } as React.CSSProperties} />
              <span className="relative flex h-full items-center gap-1.5 px-3 text-[13px] font-bold tabular-nums text-[#fff] [text-shadow:0_1px_2px_rgb(0_0_0/0.35)]">
                {lead && <Icon name="check" className="size-3.5" />}{n}%
              </span>
            </span>
            <span aria-hidden className={`why-faces ${cls} absolute left-2 top-2 flex -space-x-2`}>
              {["#c46a3c", "#d9a441", "#8a5a44"].slice(0, lead ? 3 : 1).map((c) => <span key={c} className="size-7 rounded-full ring-2 ring-[#fff]" style={{ background: c }} />)}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/** The piece as a pattern on the cutting table, then sewn and worn. */
function Made({ cutout, worn }: { cutout: string; worn: string }) {
  return (
    <>
      <img src={worn} alt="" loading="lazy" decoding="async" className="why-made-worn absolute inset-0 size-full object-cover object-top" />
      <span className="why-made-cloth absolute inset-0 grid place-items-center bg-[#efe6da] p-8">
        <img src={cutout} alt="" loading="lazy" decoding="async" className="max-h-full object-contain drop-shadow-[0_14px_18px_rgb(0_0_0/0.25)]" />
        <svg aria-hidden viewBox="0 0 100 133" preserveAspectRatio="none" className="absolute inset-4 size-[calc(100%-2rem)]"><rect x="1" y="1" width="98" height="131" rx="8" className="why-stitch" /></svg>
        <span className="absolute left-4 top-4 grid size-10 place-items-center rounded-full bg-[#fff] text-[#1c1714] shadow-e2"><Icon name="scissors" className="size-5" /></span>
      </span>
    </>
  );
}
