"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { suitsShopper } from "@nyambika/contracts/audience";
import { formatMoney } from "@nyambika/contracts/money";
import { Icon, type IconName } from "@/components/icons";
import { Fact } from "@/components/kit";
import { MediaCreditButton } from "@/components/media-credit";
import { LocalTitle } from "@/components/product-copy";
import { Price } from "@/components/region";
import { useSizeRecommendation } from "@/components/size-hint";
import { rwf } from "@/lib/api";
import type { MakerProduct, MakerSpace } from "@/lib/maker";
import type { Commerce } from "@/lib/region";
import { askSignIn } from "@/lib/auth-ask";
import { useSession } from "@/lib/session";
import { PieceActions } from "../../piece-actions";
import { useOnMe } from "./use-on-me";
import { useMorphTemplate } from "@/lib/morph";
import { inFamily, useMyColours } from "@/lib/colours";
const GoesWith = dynamic(() => import("@/components/goes-with").then((m) => m.GoesWith), { ssr: false });
const LightTest = dynamic(() => import("@/components/light-test").then((m) => m.LightTest), { ssr: false });
const SeeItMove = dynamic(() => import("@/components/see-it-move").then((m) => m.SeeItMove), { ssr: false });
const FitXray = dynamic(() => import("@/components/fit-xray").then((m) => m.FitXray), { ssr: false });
const MorphStudio = dynamic(() => import("@/components/morph-sheet").then((m) => m.MorphStudio), { ssr: false });

// Only needed once the shopper asks to see it on themselves.
const loadStage = () => import("@/components/twin-stage");
const TwinStage = dynamic(() => loadStage().then((m) => m.TwinStage), { ssr: false });
const Making = dynamic(() => loadStage().then((m) => m.Making), { ssr: false });
const OwnPieces = dynamic(() => import("@/components/twin-sheet").then((m) => m.OwnPieces), { ssr: false });
const TryDemo = dynamic(() => import("@/components/try-demo").then((m) => m.TryDemo), { ssr: false });
const TwinSheet = dynamic(() => import("@/components/twin-sheet").then((m) => m.TwinSheet), { ssr: false });
const SizeFit = dynamic(() => import("@/components/size-fit").then((m) => m.SizeFit), { ssr: false });
const LimitState = dynamic(() => import("@/components/limit-state").then((m) => m.LimitState), { ssr: false });

const WALLET = { MTN_MOMO: "MTN", AIRTEL_MONEY: "Airtel", MPESA: "M-Pesa" } as const;

/** One stage, two views of the same garment: by itself, and on the shopper. The colour and size chosen drive everything. */
export function PieceView({ maker, product, commerce, description }: { maker: MakerSpace; product: MakerProduct; commerce: Commerce | null; description: string | null }) {
  const { me, t } = useSession();
  const [vi, setVi] = useState(0);
  const [studio, setStudio] = useState<string | null>(null); // an "on an AI model" photo picked from the strip
  const [playing, setPlaying] = useState(true); // the demo loops until the shopper takes over
  const [size, setSize] = useState<string | null>(null);
  const [fitting, setFitting] = useState(false);
  const [stale, setStale] = useState(0); // measurements may have changed in the fit sheet
  const [comparing, setComparing] = useState(false);
  const v = product.variants[vi];
  const shots = [v.demo, ...product.studio].filter((s): s is string => Boolean(s));
  const src = studio ?? v.image;
  const minor = commerce?.prices[product.id];
  // Cut for someone else: it can be bought, as a gift, but not tried on.
  const suits = suitsShopper(product.audience, me?.wears);
  const canTry = product.readiness === "READY" && suits;
  const mine = useOnMe(product, v.id);
  const tpl = useMorphTemplate(product.id);
  const [designing, setDesigning] = useState(false);
  const [wantDesign, setWantDesign] = useState(false); // asked before the look was ready: open once it is
  const { on, photo, looks, making, start, stop } = mine;
  const rec = useSizeRecommendation(product.id, v.id, Boolean(me), stale);
  const best = rec && v.sizes.includes(rec.size) ? rec.size : null;
  const chosen = size && v.sizes.includes(size) ? size : best;

  // While another colour is being made, the last one stays on.
  const [last, setLast] = useState<string | null>(null);
  const ready = Boolean(looks[v.id]);
  useEffect(() => {
    if (on && ready) setLast(v.id);
  }, [on, ready, v.id]);
  const worn = looks[v.id] ?? (last ? looks[last] : undefined);
  const now = worn ? { src: worn.src, alt: `You in ${product.title}, ${worn.look.variant.colourName}. AI preview` } : photo ? { src: photo, alt: "Your photo" } : null;
  const busy = making.includes(v.id);
  const canDemo = canTry && Boolean(v.cutout);
  const demoing = canDemo && playing && !studio && !on;
  const view = (picture: string | null, play = false) => {
    stop();
    setStudio(picture);
    setPlaying(play);
  };

  const garment = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (wantDesign && worn && !busy) { setWantDesign(false); setDesigning(true); }
  }, [wantDesign, worn, busy]);
  async function design() {
    if (!me && !(await askSignIn(t("morph.yours")))) return;
    if (worn) return setDesigning(true);
    setWantDesign(true); // the designer works on the shopper's own look, so make it first
    if (!on) tryOn();
  }
  const tryOn = () => {
    start();
    // From the bar at the foot of a phone screen the picture may be out of sight.
    if ((stage.current?.getBoundingClientRect().top ?? 0) < 0) stage.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  // The garment leans towards the pointer. Mouse only, and not when motion is unwelcome.
  const tilt = (e: PointerEvent<HTMLDivElement>, rest = false) => {
    const el = garment.current;
    if (!el || e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const b = el.getBoundingClientRect();
    const [x, y] = [(e.clientX - b.left) / b.width - 0.5, (e.clientY - b.top) / b.height - 0.5];
    el.style.transform = rest ? "" : `perspective(1100px) rotateY(${x * 7}deg) rotateX(${-y * 7}deg)`;
  };
  // The garment leaves its picture for the shopper's body as the view turns over.
  useEffect(() => {
    if (on) void loadStage().then((m) => m.flyTo(garment.current, stage.current));
  }, [on]);
  const pick = (i: number) => {
    led.current = true;
    setStudio(null);
    setVi(i);
  };
  // Their colours first: learned from what they keep and share, never from their skin (lib/colours.ts).
  const hues = useMyColours();
  const theirs = (hex: string) => hues.some((h) => inFamily(hex, h.word));
  // Marked only when it singles some out: if every colour is one of theirs, saying so tells them nothing.
  const yours = (hex: string) => theirs(hex) && !product.variants.every((x) => theirs(x.colourHex));
  const swatches = product.variants.map((x, i) => ({ x, i })).sort((a, b) => Number(yours(b.x.colourHex)) - Number(yours(a.x.colourHex)));
  // Open in one of their colours, once, unless they chose or a colour was handed over.
  const led = useRef(false);
  useEffect(() => {
    if (led.current || !hues.length) return;
    led.current = true;
    if (vi !== 0 || on || yours(product.variants[0].colourHex)) return;
    const i = product.variants.findIndex((x) => yours(x.colourHex));
    if (i > 0) setVi(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hues]);
  // In the "on me" view a new colour goes straight on.
  useEffect(() => {
    if (on) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.id]);

  // Handed over from elsewhere: ?on=me&colour=<variant>
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("on") !== "me") return;
    led.current = true;
    const i = product.variants.findIndex((x) => x.id === q.get("colour"));
    if (i > 0) setVi(i);
    if (canTry) start();
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const layer = (shown: boolean) => `col-start-1 row-start-1 transition-[opacity,transform] duration-500 ease-[var(--ease-out)] motion-reduce:transition-none ${shown ? "" : "pointer-events-none scale-[.94] opacity-0"}`;
  const sells: [IconName, string, string][] = [
    ["moto", "Delivery", commerce ? formatMoney(commerce.domesticDeliveryMinor, commerce.currency) : rwf(2000)],
    ...(commerce && commerce.wallets.length ? [["phone", "Mobile money", commerce.wallets.map((w) => WALLET[w]).join(" · ")] as [IconName, string, string]] : []),
    ["store", "Paid directly", "to the maker"],
  ];
  const thumb = (active: boolean) => `press relative aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-sm bg-fill transition-shadow ${active ? "ring-2 ring-fg ring-offset-2 ring-offset-surface" : "ring-1 ring-line"}`;
  const tool = "press grid size-11 place-items-center rounded-full backdrop-blur-sm transition-colors";
  return (
    <div className="px-4 [--h:min(60dvh,calc(125vw-40px))] lg:grid lg:grid-cols-[calc(var(--h)*.8)_minmax(0,1fr)] lg:items-start lg:gap-14 lg:px-0 lg:[--h:min(70dvh,740px)]">
      <section aria-label="Photos" className="lg:sticky lg:top-24">
        <div ref={stage} className="relative isolate grid h-[var(--h)] place-items-center">
          {/* A glow in the garment's own colour; it changes with the colour chosen. */}
          <span aria-hidden className="pointer-events-none absolute inset-[6%] -z-10 scale-110 rounded-full opacity-45 blur-3xl transition-colors duration-700" style={{ backgroundColor: v.colourHex }} />
          <div inert={on} className={`${layer(!on)} grid w-full place-items-center`}>
          <div ref={garment} onPointerMove={tilt} onPointerLeave={(e) => tilt(e, true)} className={`animate-rise relative aspect-[4/5] w-[min(100%,calc(var(--h)*.8))] overflow-hidden rounded-[28px] bg-fill shadow-e2 transition-transform duration-300 ease-out`}>
            {src && <img key={src} src={src} alt={`${product.title}${studio ? " on an AI model" : ` in ${v.colourName}`}`} className={`size-full animate-fade object-cover ${studio && studio === v.demo ? "object-top" : ""}`} />}
            {demoing && <TryDemo key={v.id} cutout={v.cutout!} result={v.demo ?? null} />}
            {studio && <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-[#fff]"><Icon name="sparkle" className="size-3" /> AI model</span>}
            <MediaCreditButton key={`credit ${src}`} src={src} className="absolute right-3 top-3" />
            {canTry && (
              <button type="button" onClick={tryOn} onPointerEnter={() => void loadStage()} className="try-cta absolute inset-x-0 bottom-5 z-10 mx-auto grid min-h-[60px] w-fit">
                <span className="try-cta-face px-7 text-[17px]">
                  {looks[v.id] ? <Face src={looks[v.id].src} /> : <Icon name={busy || mine.waiting ? "hourglass" : "sparkle"} className="try-cta-spark size-[22px]" />}
                  {t("twin3d.tryIn3d")}
                </span>
              </button>
            )}
            {!suits && <OwnPieces className="absolute inset-x-0 bottom-5 mx-auto w-fit rounded-full! shadow-e2" />}
          </div>
          </div>
          {on && (
            <div className={`${layer(true)} grid w-full animate-fade place-items-center`}>
              {now ? (
                <TwinStage now={now} by="reveal" before={comparing && worn && photo ? { src: photo, alt: "Your photo" } : null} className="w-[min(100%,calc(var(--h)*var(--r)))]">
                  {busy && <span aria-hidden className="tw-sheen" />}
                  <button type="button" onClick={stop} aria-label={t("piece.garment")} title={t("piece.garment")} className="press absolute left-3 top-3 z-20 size-16 animate-pop overflow-hidden rounded-sm bg-[#f3efe9] shadow-e2 ring-2 ring-[#fff]">
                    {v.image && <img src={v.image} alt="" className="size-full object-cover" />}
                  </button>
                  {worn && (
                    <div className="absolute right-3 top-3 z-20 flex flex-col gap-2">
                      <button type="button" aria-pressed={comparing} aria-label="Compare" title="Compare" onClick={() => setComparing(!comparing)} className={`${tool} ${comparing ? "bg-[#fff] text-[#1c1714]" : "bg-[#1c1714]/50 text-[#fff] hover:bg-[#1c1714]/75"}`}><Icon name="swap" className="size-5" /></button>
                      <Link href={`/mirror/3d?variant=${worn.look.variant.id}`} aria-label="Open MyTwin" title="MyTwin" className={`${tool} bg-[#1c1714]/50 text-[#fff] hover:bg-[#1c1714]/75`}><Icon name="hanger" className="size-5" /></Link>
                    </div>
                  )}
                  {worn && !busy && !comparing && <LightTest src={worn.src} lookId={worn.look.id} />}
                  {worn && !busy && !comparing && <SeeItMove src={worn.src} lookId={worn.look.id} category={product.category} />}
                  {worn && !busy && !comparing && <FitXray lookId={worn.look.id} productId={product.id} variantId={worn.look.variant.id} size={chosen} onMeasure={() => setFitting(true)} />}
                  {busy && <Making key={v.id} usual={mine.usual} cutout={v.image} />}
                </TwinStage>
              ) : (
                <div className="skeleton aspect-[2/3] h-[var(--h)] rounded-[28px]" />
              )}
            </div>
          )}
        </div>

        {on && <p className="mt-2 text-center text-xs text-mut">{t("twin3d.disclaimer")}</p>}
        {mine.error != null && <div className="mx-auto mt-4 max-w-md"><LimitState error={mine.error} onRetry={() => { mine.clearError(); start(); }} /></div>}

        {(shots.length > 0 || canDemo) && (
          <div className="no-scrollbar mt-4 flex justify-center gap-3 overflow-x-auto p-1">
            <button type="button" aria-label="Photo of the garment" aria-pressed={!on && !studio && !demoing} onClick={() => view(null)} className={thumb(!on && !studio && !demoing)}>
              <img src={v.image ?? undefined} alt="" className="size-full object-cover" />
            </button>
            {canDemo && (
              <button type="button" aria-label={demoing ? "Stop the demo" : "See how it works"} aria-pressed={demoing} onClick={() => view(null, !demoing)} className={thumb(demoing)}>
                <img src={v.demo ?? v.cutout ?? undefined} alt="" className="size-full object-cover object-top" />
                <span className="absolute inset-0 grid place-items-center bg-[#1c1714]/35 text-[#fff]"><Icon name={demoing ? "pause" : "play"} className="size-5" /></span>
              </button>
            )}
            {shots.map((s, i) => (
              <button key={s} type="button" aria-label={`Photo on an AI model ${i + 1}`} aria-pressed={!on && studio === s} onClick={() => view(s)} className={thumb(!on && studio === s)}>
                <img src={s} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" />
              </button>
            ))}
          </div>
        )}
      </section>

      <section aria-label="Details" className="tw-stagger min-w-0 max-w-[560px] pt-6 max-lg:max-w-none lg:pt-2">
        <h1 className="text-balance font-display text-[28px] font-bold leading-[1.1] tracking-[-0.02em] lg:text-[44px]"><LocalTitle productId={product.id} fallback={product.title} /></h1>
        <p className="mt-2 text-xl font-semibold tabular-nums lg:text-2xl">
          {commerce && minor != null ? <Price minor={minor} currency={commerce.currency} approxClassName="text-fg-muted" /> : rwf(product.priceRwf)}
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          <li><Fact icon={product.madeToOrder ? "hourglass" : v.inStock ? "checkCircle" : "x"}>{product.madeToOrder ? `Made to order · ${product.leadTimeDays} days` : v.inStock ? "In stock" : "Out of stock"}</Fact></li>
          {(product.audience === "WOMEN" || product.audience === "MEN") && <li><Fact icon="person">{t(product.audience === "MEN" ? "wears.men" : "wears.women")}</Fact></li>}
          {product.makers.length > 0 && <li><Fact icon="hand">{product.makers.join(", ")}</Fact></li>}
        </ul>

        <p className="mt-6 text-sm"><span className="text-fg-muted">{t("shop.colour")}</span> <b className="font-semibold">{v.colourName}</b>{yours(v.colourHex) && <span className="animate-fade font-semibold text-gold"> · {t("colour.yours")}</span>}</p>
        <div className="mt-2.5 flex flex-wrap gap-3" role="radiogroup" aria-label="Colour">
          {swatches.map(({ x, i }) => (
            <button key={x.id} type="button" role="radio" aria-checked={i === vi} aria-label={yours(x.colourHex) ? `${x.colourName}, ${t("colour.yours")}` : x.colourName} title={x.colourName} onClick={() => pick(i)} className={`hit press relative size-10 rounded-full transition-shadow duration-300 ${i === vi ? "ring-2 ring-fg ring-offset-4 ring-offset-surface" : "ring-1 ring-border"}`} style={{ background: x.colourHex }}>
              {yours(x.colourHex) && <span aria-hidden className="absolute -right-1 -top-1 grid size-[18px] place-items-center rounded-full bg-surface shadow-e1"><Icon name="sparkle" className="size-3 text-gold" /></span>}
            </button>
          ))}
        </div>

        {suits && <GoesWith productId={product.id} variantId={v.id} />}

        {tpl?.customizable && canTry && (
          <button type="button" onClick={() => void design()} aria-busy={wantDesign} className="press btn-soft mt-5 flex w-full items-center gap-3.5 rounded-[22px] p-3 pr-4 text-left">
            <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-[conic-gradient(#e0703f,#f2b84b,#7fb069,#3c8dc4,#8b5cf6,#e0703f)] p-[3px]"><span className="grid size-full place-items-center rounded-full bg-surface-2"><Icon name="scissors" className={`size-5 text-accent ${wantDesign ? "animate-pulse" : ""}`} /></span></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-bold">{t("morph.yours")}</span>
              <span className="block truncate text-sm text-fg-muted">{t("morph.yoursSub")}</span>
            </span>
            <Icon name="chevron" className="size-5 shrink-0 text-fg-muted" />
          </button>
        )}

        <div className="mt-6 flex min-h-11 items-center justify-between gap-3 text-sm">
          <p><span className="text-fg-muted">{t("shop.size")}</span> {best && suits && <b className="font-semibold">{best} suits you</b>}</p>
          {suits && v.sizes.length > 1 && <button type="button" onClick={async () => { if (me || (await askSignIn(t("size.mine")))) setFitting(true); }} className="press inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 font-semibold text-accent"><Icon name="ruler" className="size-[18px]" /> {t(best ? "size.how" : "size.mine")}</button>}
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
          {v.sizes.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={s === chosen} onClick={() => setSize(s)} className={`press min-h-11 min-w-12 rounded-full px-4 text-[15px] font-semibold transition-colors ${s === chosen ? "bg-fg text-surface" : "bg-fill hover:bg-surface-3"}`}>{s}</button>
          ))}
        </div>

        <PieceActions maker={maker} product={product} variantIndex={vi} commerce={commerce} size={chosen} onTry={canTry && !on ? tryOn : null} />

        <ul className="mt-5 grid auto-cols-fr grid-flow-col divide-x divide-line rounded-[20px] bg-fill py-4 text-center text-[13px] leading-snug">
          {sells.map(([icon, head, sub]) => (
            <li key={head} className="min-w-0 px-2"><Icon name={icon} className="mx-auto mb-1.5 size-5 text-accent" /><b className="block font-semibold">{head}</b><span className="text-fg-muted">{sub}</span></li>
          ))}
        </ul>

        {description && <p className="mt-6 text-[15px] leading-relaxed text-fg-muted">{description}</p>}
      </section>
      {fitting && <SizeFit productId={product.id} variantId={v.id} size={chosen} gender={product.audience === "UNISEX" ? (me?.wears ?? "WOMEN") : product.audience} onPick={(s) => { setSize(s); setStale((n) => n + 1); }} onClose={() => { setFitting(false); setStale((n) => n + 1); }} />}
      {designing && worn && <MorphStudio look={worn.look} onClose={() => setDesigning(false)} />}
      {mine.needs && <TwinSheet audience={mine.audience} onClose={stop} />}
    </div>
  );
}

/** The shopper's face from a finished look: this one is ready to see. */
function Face({ src }: { src: string }) {
  return <span className="relative -ml-3 size-9 animate-pop overflow-hidden rounded-full bg-fill"><img src={src} alt="" className="size-full origin-top scale-[2.2] object-cover object-top" /></span>;
}
