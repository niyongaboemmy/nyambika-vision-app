"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BodyGuide, TWIN_HEADING, TWIN_LAYOUT, TWIN_STAGE } from "@/components/body-guide";
import { CircleAsk } from "@/components/circle-ask";
import { DetourLink } from "@/components/detour-link";
import { HoldToBuy } from "@/components/hold-to-buy";
import { OCCASIONS, occasionHref } from "@/lib/occasions";
import { Icon, type IconName } from "@/components/icons";
import { Fact, Skel } from "@/components/kit";
import { LimitState } from "@/components/limit-state";
import { TwinShelf } from "@/components/twin-shelf";
import { flyTo, Making, TwinStage, type Arrival } from "@/components/twin-stage";
import { LookPrice } from "@/components/region";
import { Screen, TopBar } from "@/components/ui";
import { GenderPicker } from "@/components/gender-picker";
import { api, rwf } from "@/lib/api";
import { useFlag } from "@/lib/flags";
import { isRendering, untilMade, type Look, type TriedLook } from "@/lib/looks";
import { withReturn } from "@/lib/nav";
import { useSession } from "@/lib/session";
import type { ShelfItem } from "@/lib/twin3d";
import { useLocalImages } from "@/lib/use-local-images";

export default function Twin3dPage() {
  return (
    <Suspense fallback={<Screen><div className="skeleton m-6 h-[60dvh] rounded-[32px]" /></Screen>}>
      <Twin3d />
    </Suspense>
  );
}

/** MyTwin: the shopper's own photo, dressed in place. A flat picture on purpose; the address keeps its old name. */
function Twin3d() {
  const { me, loading, t } = useSession();
  const router = useRouter();
  const wanted = useSearchParams().get("variant");
  const here = `/mirror/3d${wanted ? `?variant=${wanted}` : ""}`;
  const [photo, setPhoto] = useState<string | null | undefined>(undefined); // undefined = still loading
  const [error, setError] = useState<unknown>(null);
  const keep = useLocalImages();

  useEffect(() => {
    if (!loading && !me) router.replace(`/signin?next=${encodeURIComponent(here)}`);
  }, [loading, me, router, here]);

  const id = me?.id;
  const load = useCallback(async () => {
    setError(null);
    try {
      const { twin } = await api<{ twin: { preview: string } | null }>("/twin");
      setPhoto(twin ? await keep(twin.preview) : null);
    } catch (e) {
      setError(e);
    }
  }, [keep]);
  useEffect(() => {
    if (id) void load();
  }, [id, load]);

  return (
    <Screen>
      <TopBar back="/mirror" title={t("twin3d.title")} />
      {error ? (
        <main className="mx-auto max-w-md px-4 pt-8"><LimitState error={error} onRetry={load} /></main>
      ) : photo === undefined ? (
        <main className={TWIN_LAYOUT}><Skel className={`${TWIN_STAGE} rounded-[28px]`} /></main>
      ) : photo ? (
        <Fitting photo={photo} wanted={wanted} keep={keep} />
      ) : (
        <main className="mx-auto max-w-[760px] space-y-5 px-4 pb-12 md:px-6 lg:pt-6">
          <h2 className={TWIN_HEADING}>{t("mirror.make")}</h2>
          {/* Both ways, here: the tab is where people arrive, so it must not lead only to the camera. */}
          <div className="grid grid-cols-2 gap-3 md:gap-4">
            <WayLink href={withReturn("/mirror?photo", here)} title={t("mirror.photo")} line={t("mirror.photoLine")}>
              <span aria-hidden className="absolute inset-0 -z-10 bg-[#1c1714]" /><BodyGuide className="absolute inset-0 m-auto h-[82%]" />
            </WayLink>
            <WayLink href={withReturn("/mirror?design", here)} title={t("mirror.design")} line={t("mirror.designLine")}>
              <img src={`/people/${me?.wears === "MEN" ? "m1" : "w1"}-base.webp`} alt="" className="absolute inset-x-0 bottom-[3%] mx-auto h-[92%] transition-transform duration-700 ease-[var(--ease-spring)] group-hover:scale-[1.04]" />
            </WayLink>
          </div>
          <ul className="flex flex-wrap justify-center gap-2">
            <li><Fact icon="lock">{t("twin3d.encrypted")}</Fact></li>
            <li><Fact icon="person">{t("twin3d.onlyYou")}</Fact></li>
          </ul>
        </main>
      )}
    </Screen>
  );
}

function WayLink({ href, title, line, children }: { href: string; title: string; line: string; children: ReactNode }) {
  return (
    <Link href={href} className="press group overflow-hidden rounded-[26px] bg-fill shadow-e1 transition-shadow hover:shadow-e2">
      <span className="studio-wall relative isolate block h-[44dvh] max-h-[460px] overflow-hidden text-[#fff]">{children}</span>
      <span className="flex items-center justify-between gap-2 p-4">
        <span className="min-w-0"><span className="block text-[17px] font-bold">{title}</span><span className="block text-sm text-mut">{line}</span></span>
        <Icon name="chevron" className="size-5 shrink-0 text-gold transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

interface Worn {
  look: Look;
  /** Full picture, held by the page; until it is fetched the small copy stands in. */
  src?: string;
  thumb: string;
}

/** Garments being made at once; the rest of the shop stays free to browse. */
const BringRow = dynamic(() => import("@/components/bring").then((m) => m.BringRow), { ssr: false });
const LightTest = dynamic(() => import("@/components/light-test").then((m) => m.LightTest), { ssr: false });
const SeeItMove = dynamic(() => import("@/components/see-it-move").then((m) => m.SeeItMove), { ssr: false });
const FitXray = dynamic(() => import("@/components/fit-xray").then((m) => m.FitXray), { ssr: false });
const AT_ONCE = 3;
/** Newest looks kept at hand; the rest are one tap away. */
const AT_HAND = 8;

function Fitting({ photo, wanted, keep }: { photo: string; wanted: string | null; keep: (src: string) => Promise<string> }) {
  const { me, t } = useSession();
  const arMirror = useFlag("ar.mirror_pilot");
  const [rail, setRail] = useState<ShelfItem[] | null>(null);
  const [looks, setLooks] = useState<Worn[] | null>(null); // everything tried on this photo, newest first; null = loading
  const [making, setMaking] = useState<string[]>([]); // variants, in the order they were asked for
  const [onNow, setOnNow] = useState<string | null>(null); // variant worn; null = own clothes
  const [against, setAgainst] = useState<string | null | undefined>(undefined); // compare: variant, null = own clothes, undefined = off
  const [by, setBy] = useState<Arrival>("next"); // how the next picture comes in
  const [touring, setTouring] = useState(false); // the lookbook plays
  const [ask, setAsk] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<unknown>(null);
  const [usual, setUsual] = useState(90); // seconds a look takes, from the last one
  const latest = useRef<string | null>(null); // only the last garment tapped puts itself on
  const asked = useRef(new Set<string>());
  const visit = useRef(0); // moves on when the page closes or the rail changes, so late looks are dropped
  useEffect(() => () => void visit.current++, []);

  const put = useCallback((w: Worn) => setLooks((l) => [w, ...(l ?? []).filter((x) => x.look.variant.id !== w.look.variant.id)]), []);

  /** Wait for a look being made, then add it to the list; the last one asked for is put on. */
  const follow = useCallback(async (variantId: string, begin: () => Promise<Look>) => {
    if (asked.current.has(variantId) || asked.current.size >= AT_ONCE) return;
    const mine = visit.current;
    const live = () => visit.current === mine;
    asked.current.add(variantId);
    setMaking((m) => [...m, variantId]);
    const started = Date.now();
    try {
      let look = await begin();
      const fresh = look.status === "QUEUED";
      look = await untilMade(look, live);
      if (!live()) return;
      if (look.status !== "DELIVERED" || !look.image) throw new Error(`${look.product.title}: ${t(look.offline ? "looks.offline" : look.status === "WITHHELD" ? "looks.withheld" : "looks.failed")}`);
      const src = await keep(look.image);
      if (!live()) return;
      if (fresh && asked.current.size === 1) setUsual(Math.max(5, Math.round((Date.now() - started) / 1000)));
      put({ look, src, thumb: src });
      if (latest.current === variantId) {
        setTouring(false);
        setAgainst(undefined);
        setBy("reveal");
        setOnNow(variantId);
        navigator.vibrate?.(8);
      }
    } catch (e) {
      if (live()) setError(e);
    } finally {
      if (live()) {
        asked.current.delete(variantId);
        setMaking((m) => m.filter((x) => x !== variantId));
      }
    }
  }, [keep, put, t]);

  const dress = useCallback((variantId: string) => {
    if (asked.current.size >= AT_ONCE) return;
    latest.current = variantId;
    setError(null);
    void follow(variantId, () => api<Look>("/looks/try", { method: "POST", json: { variantId } }));
  }, [follow]);

  const load = useCallback(async () => {
    const mine = visit.current;
    setRail(null);
    void api<ShelfItem[]>("/twin3d/wardrobe").catch(() => []).then((r) => visit.current === mine && setRail(r));
    const tried = await api<TriedLook[]>("/looks/tried").catch(() => []);
    if (visit.current !== mine) return;
    setLooks(tried.flatMap((l) => (l.thumb ? [{ look: l, thumb: l.thumb }] : [])));
    // Left while something was being made: pick it up again, oldest first.
    for (const l of tried.filter((x) => isRendering(x.status)).reverse()) void follow(l.variant.id, async () => l);
  }, [follow]);
  useEffect(() => void load(), [load]);

  /** Fetch the full picture of a look from an earlier visit. Its link may have run out, so ask for a new one if needed. */
  const sharpen = useCallback(async (w: Worn | null) => {
    if (!w || w.src) return;
    const mine = visit.current;
    try {
      const src = await keep(w.look.image!).catch(async () => keep((await api<Look>(`/looks/${w.look.id}`)).image!));
      if (visit.current === mine) setLooks((l) => l && l.map((x) => (x.look.id === w.look.id ? { ...x, src, thumb: src } : x)));
    } catch (e) {
      if (visit.current === mine) setError(e);
    }
  }, [keep]);

  const find = (id: string | null) => looks?.find((x) => x.look.variant.id === id) ?? null;
  const order = [null, ...(looks ?? []).map((x) => x.look.variant.id)];
  /** Wear something already made, or the shopper's own clothes (null). While comparing, the one it replaces goes left. */
  const wear = (variantId: string | null, how?: Arrival) => {
    latest.current = null;
    setError(null);
    setTouring(how === "tour");
    if (variantId === onNow) return;
    if (against !== undefined) setAgainst(onNow);
    setBy(how ?? (order.indexOf(variantId) > order.indexOf(onNow) ? "next" : "back"));
    setOnNow(variantId);
    void sharpen(find(variantId));
  };
  const step = (n: 1 | -1, how: Arrival = n > 0 ? "next" : "back") => {
    if (order.length > 1) wear(order[(order.indexOf(onNow) + n + order.length) % order.length], how);
  };
  const pick = (variantId: string, card?: HTMLElement) => {
    if (find(variantId)) wear(variantId);
    else dress(variantId);
    if (!card) return;
    flyTo(card, stage.current);
    // On a phone the shelf can be below the twin: bring the twin back into view.
    if ((stage.current?.getBoundingClientRect().top ?? 0) < 0) stage.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  // The lookbook: every look in turn, until it is stopped or something else is tapped.
  const turn = useRef(step);
  turn.current = step;
  useEffect(() => {
    if (!touring) return;
    const id = setInterval(() => document.visibilityState === "visible" && turn.current(1, "tour"), 2800);
    return () => clearInterval(id);
  }, [touring]);

  // A link to one garment: put on the saved look if there is one, otherwise make it.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!wanted || !looks || opened.current === wanted) return;
    opened.current = wanted;
    pick(wanted);
  });

  const restart = () => {
    visit.current++;
    asked.current.clear();
    latest.current = null;
    setLooks(null);
    setMaking([]);
    setOnNow(null);
    setAgainst(undefined);
    setTouring(false);
    setError(null);
    void load();
  };

  const picture = (id: string | null) => {
    const w = find(id);
    return w ? { src: w.src ?? w.thumb, alt: `You in ${w.look.product.title}, ${w.look.variant.colourName}. AI preview` } : { src: photo, alt: "Your photo" };
  };
  const look = find(onNow)?.look;
  const comparing = against !== undefined && against !== onNow;
  const compare = () => {
    setTouring(false);
    const other = onNow ? null : looks![0].look.variant.id;
    setAgainst(comparing ? undefined : other);
    if (!comparing) void sharpen(find(other));
  };
  const all = looks ?? [];
  // The worn look stays in view even when it is an old one.
  const near = all.filter((x, i) => i < AT_HAND || x.look.variant.id === onNow);
  const fresh = (rail ?? []).filter((w) => !find(w.variantId) && !making.includes(w.variantId));
  const save = async () => {
    const w = find(onNow)!;
    navigator.vibrate?.(10);
    setLooks((l) => l && l.map((x) => (x === w ? { ...x, look: { ...x.look, saved: !x.look.saved } } : x)));
    const now = await api<Look>(`/looks/${w.look.id}/save`, { method: "POST" }).catch((e) => void setError(e));
    setLooks((l) => l && l.map((x) => (x.look.id === w.look.id ? { ...x, look: { ...x.look, saved: now ? now.saved : w.look.saved } } : x)));
  };
  const share = async () => {
    if (!look) return;
    const url = `${window.location.origin}/m/${look.maker.handle}`;
    const text = `"${look.product.title}" by ${look.maker.name} · ${rwf(look.product.priceRwf)}`;
    if (navigator.share) await navigator.share({ title: look.product.title, text, url }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
  };
  const tool = "press inline-flex h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold backdrop-blur-sm transition-colors";
  return (
    <main className={`grid gap-6 px-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-start md:gap-8 md:px-6 lg:gap-14 lg:px-0 ${arMirror ? "pb-28" : "pb-12"}`}>
      <div className="relative mx-auto pl-[72px] md:sticky md:top-24 md:mx-0 lg:pl-20">
        <div ref={stage}>
          <TwinStage now={picture(onNow)} by={by} before={comparing ? picture(against) : null} onSwipe={all.length ? step : undefined} className="w-[min(calc(100vw-104px),calc(60dvh*var(--r)))] md:w-[min(38vw,calc(clamp(440px,100dvh-210px,820px)*var(--r)))]">
            {making.length > 0 && <span aria-hidden className="tw-sheen" />}
            {all.length > 0 && (
              <div className="absolute right-3 top-3 z-20 flex flex-col gap-2">
                <button type="button" aria-pressed={comparing} aria-label="Compare" title="Compare" onClick={compare} className={`${tool} w-11 ${comparing ? "bg-[#fff] text-[#1c1714]" : "bg-[#1c1714]/50 text-[#fff] hover:bg-[#1c1714]/75"}`}>
                  <Icon name="swap" className="size-5" />
                </button>
                {all.length > 1 && (
                  <button type="button" aria-pressed={touring} aria-label={touring ? "Pause lookbook" : "Play lookbook"} title="Lookbook" onClick={() => { setAgainst(undefined); if (touring) setTouring(false); else step(1, "tour"); }} className={`${tool} w-11 ${touring ? "bg-[#fff] text-[#1c1714]" : "bg-[#1c1714]/50 text-[#fff] hover:bg-[#1c1714]/75"}`}>
                    <Icon name={touring ? "pause" : "play"} className="size-5" />
                  </button>
                )}
              </div>
            )}
            {look && find(onNow)?.src && !making.length && !comparing && !touring && <LightTest key={`l-${look.id}`} src={find(onNow)!.src!} lookId={look.id} />}
            {look && find(onNow)?.src && !making.length && !comparing && !touring && <SeeItMove key={`m-${look.id}`} src={find(onNow)!.src!} lookId={look.id} category={look.product.category} />}
            {look && !making.length && !comparing && !touring && <FitXray key={look.id} lookId={look.id} productId={look.product.id} variantId={look.variant.id} size={null} />}
            {making.length > 0 && <Making key={making[0]} usual={usual} cutout={rail?.find((w) => w.variantId === making[0])?.cutout ?? null} />}
          </TwinStage>
          <p className={`mt-3 text-center text-xs text-mut transition-opacity ${look ? "" : "opacity-0"}`} aria-hidden={!look}>{t("twin3d.disclaimer")}</p>
        </div>

        {/* Beside the twin at every size, and there from the start, so nothing moves when a look arrives. */}
        <div className="no-scrollbar absolute -left-1 bottom-7 top-0 flex flex-col gap-2.5 overflow-y-auto overscroll-contain p-1">
            <div
              role="radiogroup"
              aria-label="Your looks"
              className="flex flex-col gap-2.5"
              onKeyDown={(e) => {
                const n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
                const all = [...e.currentTarget.querySelectorAll("button")];
                const to = n && all[(all.indexOf(e.target as HTMLButtonElement) + n + all.length) % all.length];
                if (!to) return;
                e.preventDefault();
                to.focus();
                to.click();
              }}
            >
              {[null, ...near.map((x) => x.look.variant.id)].map((id) => (
                <button key={id ?? "me"} type="button" role="radio" aria-checked={id === onNow} aria-label={id ? `Put on ${find(id)!.look.product.title}, ${find(id)!.look.variant.colourName}` : "My own clothes"} onClick={() => wear(id)} className={`press relative aspect-[3/4] w-[60px] shrink-0 animate-pop overflow-hidden rounded-sm bg-fill transition-opacity ${id === onNow ? "ring-2 ring-gold ring-offset-2 ring-offset-surface" : "opacity-75 ring-1 ring-line hover:opacity-100"}`}>
                  <img src={id ? find(id)!.thumb : photo} alt="" draggable={false} className="size-full object-cover object-top" />
                </button>
              ))}
            </div>
            {making.filter((v) => !find(v)).map((v) => (
              <span key={v} aria-hidden className="relative grid aspect-[3/4] w-[60px] shrink-0 animate-pop place-items-center overflow-hidden rounded-sm bg-fill p-2">
                <img src={rail?.find((w) => w.variantId === v)?.cutout ?? undefined} alt="" className="max-h-full opacity-40" />
                <span className="tw-sheen" />
              </span>
            ))}
            {all.length > 0 && <Link href="/looks" aria-label={`All tried on, ${all.length}`} className="press grid aspect-[3/4] w-[60px] shrink-0 place-content-center justify-items-center gap-0.5 rounded-sm text-xs font-semibold text-mut ring-1 ring-inset ring-line transition-colors hover:text-txt">
              <Icon name="grid" className="size-4" /> All {all.length}
            </Link>}
        </div>
      </div>

      <div className="min-w-0 space-y-8 lg:space-y-10">
        {error != null && <LimitState error={error} />}
        {look && (
          <section key={look.product.id} aria-label="Wearing" className="animate-rise border-b border-line pb-8">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Link href={`/m/${look.maker.handle}`} className="inline-flex min-h-6 items-center gap-1.5 text-sm text-mut transition-colors hover:text-txt">
                  {look.maker.name} {look.maker.verified && <Icon name="checkCircle" className="size-4 text-mint" />}
                </Link>
                <h2 className="text-balance font-display text-[22px] font-bold leading-[1.15] sm:text-[26px] tracking-[-0.02em] lg:text-[34px]">{look.product.title}</h2>
              </div>
              <button type="button" onClick={() => wear(null)} className="press grid size-11 shrink-0 place-items-center rounded-full ring-1 ring-inset ring-line hover:bg-fill" aria-label="Take it off"><Icon name="x" className="size-4" /></button>
            </div>
            <p className="mt-3 font-display text-xl font-bold tabular-nums lg:text-2xl"><LookPrice handle={look.maker.handle} productId={look.product.id} priceRwf={look.product.priceRwf} /></p>
            {look.variants.length > 1 && (
              <div className="mt-4 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Colour">
                {look.variants.map((c) => (
                  <button key={c.id} type="button" role="radio" aria-checked={c.id === onNow} aria-label={c.colourName} title={c.colourName} onClick={() => c.id !== onNow && pick(c.id)} className={`press grid size-11 place-items-center rounded-full border-2 ${c.id === onNow ? "border-gold" : "border-transparent"} ${making.includes(c.id) ? "opacity-50" : ""}`}>
                    <span className="size-8 rounded-full ring-1 ring-inset ring-fg/20" style={{ background: c.colourHex }} />
                  </button>
                ))}
                <span className="ml-1.5 text-sm text-mut">{look.variant.colourName}</span>
              </div>
            )}
            <div className="mt-6 flex items-center gap-2.5 [&>.grad-cta]:min-h-[52px] [&>.grad-cta]:flex-1 [&>.grad-cta]:justify-center lg:[&>.grad-cta]:max-w-[300px]">
              <HoldToBuy key={look.id} look={look} />
              {([["heart", look.saved ? "Saved" : "Save", save], ["users", "Ask friends", () => setAsk(true)], ["share", "Share", share]] as const).map(([icon, label, run]) => (
                <button key={icon} type="button" aria-label={label} title={label} aria-pressed={icon === "heart" ? look.saved : undefined} onClick={() => void run()} className="press grid size-[52px] shrink-0 place-items-center rounded-full ring-1 ring-inset ring-line hover:bg-fill">
                  <Icon key={String(look.saved)} name={icon} filled={icon === "heart" && look.saved} className={`size-5 ${icon === "heart" && look.saved ? "animate-pop text-terra" : ""}`} />
                </button>
              ))}
            </div>
            <CircleAsk look={look} open={ask} onClose={() => setAsk(false)} />
          </section>
        )}

        <section aria-labelledby="try" className="@container">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-3">
            <h2 id="try" className="font-display text-[22px] font-bold tracking-[-0.01em] lg:text-[26px]">{t("twin3d.pick")}</h2>
            <button type="button" disabled={!fresh.length || making.length >= AT_ONCE} onClick={() => pick(fresh[Math.floor(Math.random() * fresh.length)].variantId)} className="press inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-gold ring-1 ring-inset ring-line hover:bg-fill disabled:opacity-40">
              <Icon name="sparkle" className="size-4" /> Surprise me
            </button>
          </div>
          {me && !me.wears ? <GenderPicker onDone={restart} /> : <TwinShelf items={rail} worn={onNow} tried={(id) => Boolean(find(id))} making={making} full={making.length >= AT_ONCE} onPick={pick} />}
        </section>

        {/* Clothes from anywhere: seen on someone, a fabric bought at the market, the closet at home. */}
        {me?.wears && (
          <section aria-labelledby="bring">
            <h2 id="bring" className="mb-3 font-display text-[22px] font-bold tracking-[-0.01em] lg:text-[26px]">{t("bring.title")}</h2>
            <BringRow />
            <Link href="/tryon" className="press btn-soft mt-2.5 flex items-center gap-3 rounded-[20px] p-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-fill text-accent"><Icon name="sparkle" className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold leading-tight">{t("tryon.title")}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-muted">{t("tryon.entry")}</span>
              </span>
              <Icon name="chevron" className="size-5 shrink-0 text-mut" />
            </Link>
            <Link href="/sew" className="press btn-soft mt-2.5 flex items-center gap-3 rounded-[20px] p-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-fill text-accent"><Icon name="needle" className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold leading-tight">{t("sew.title")}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-muted">{t("sew.entry")}</span>
              </span>
              <Icon name="chevron" className="size-5 shrink-0 text-mut" />
            </Link>
          </section>
        )}

        {/* Trying on for something, not only for one garment: the assistant dresses the twin for the day. */}
        <section aria-labelledby="for">
          <h2 id="for" className="mb-3 font-display text-[22px] font-bold tracking-[-0.01em] lg:text-[26px]">{t("try.for")}</h2>
          <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            {OCCASIONS.map((k) => (
              <li key={k} className="shrink-0"><Link href={occasionHref(t(k))} className="press inline-flex min-h-11 items-center rounded-full bg-fill px-4 text-sm font-semibold hover:bg-fill-2">{t(k)}</Link></li>
            ))}
          </ul>
        </section>

        <nav aria-label="MyTwin" className="grid grid-cols-3 gap-2 border-t border-line pt-6">
          <Tile href="/mirror" icon="person">{t("mirror.title")}</Tile>
          <Tile href="/mirror?retake=1" icon="camera">New photo</Tile>
          <Tile href="/trust" icon="shield">Privacy</Tile>
        </nav>
      </div>

      {arMirror && (
        <nav aria-label="Mirror mode" className="fixed inset-x-0 bottom-[max(env(safe-area-inset-bottom),14px)] z-30 flex justify-center">
          <div className="glass flex max-w-[calc(100%-32px)] rounded-full p-1.5 shadow-e3">
            <span aria-current="page" className="flex min-h-11 min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-fg px-4 text-sm font-bold text-surface"><Icon name="person" className="size-4 shrink-0" /> <span className="truncate">{t("twin3d.title")}</span></span>
            <Link href={`/mirror/ar${look ? `?variant=${look.variant.id}` : ""}`} className="flex min-h-11 min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-bold text-mut"><Icon name="mirror" className="size-4 shrink-0" /> <span className="truncate">{t("twin3d.ar")}</span></Link>
          </div>
        </nav>
      )}
    </main>
  );
}


function Tile({ href, icon, children }: { href: string; icon: IconName; children: ReactNode }) {
  return (
    <DetourLink href={href} className="press flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-md text-sm font-medium text-mut transition-colors hover:bg-fill hover:text-txt">
      <Icon name={icon} className="size-5 text-gold" /> {children}
    </DetourLink>
  );
}
