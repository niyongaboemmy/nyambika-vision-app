"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { toast } from "@/components/kit";
import { LightTest } from "@/components/light-test";
import { ErrorNote, Screen, Spinner, TopBar } from "@/components/ui";
import { api, ApiError, rwf } from "@/lib/api";
import type { OwnPiece } from "@/lib/own";
import { useSession } from "@/lib/session";
import { pieceHref } from "@/lib/site-chrome";
import { addGarment, addPerson, hold, making, type Person, type ShopGarment, type Studio, type Try, type Who } from "@/lib/tryon";
import { useApi } from "@/lib/use-api";

type Step = "home" | "who" | "what" | "stage" | "history";
type Src = "photo" | "closet" | "shop";
const KINDS = ["dress", "top", "skirt", "shirt"] as const;
const SRC: { id: Src; label: "tryon.srcPhoto" | "tryon.srcCloset" | "tryon.srcShop" }[] = [{ id: "photo", label: "tryon.srcPhoto" }, { id: "closet", label: "tryon.srcCloset" }, { id: "shop", label: "tryon.srcShop" }];
const card = "rounded-[24px] bg-surface-2 p-4 shadow-e1 ring-1 ring-inset ring-border lg:p-5";
const pill = (on: boolean) => `press inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors ${on ? "bg-fg text-surface" : "bg-fill text-fg hover:bg-fill-2"}`;
const ring = (on: boolean) => (on ? "ring-2 ring-inset ring-accent" : "ring-1 ring-inset ring-border");

/**
 * Try-on as a service of its own: any garment (a photo, the closet, the shop) on MyTwin or on a photo of a person.
 * A phone walks through it one step at a time (who, what, the look); a large screen shows all of it as one workspace.
 * Signed links to private pictures live five minutes, so the lists are read again before that.
 */
export default function TryOnStudio() {
  const { me, t } = useSession();
  const router = useRouter();
  const studio = useApi<Studio>(me ? "/tryon/studio" : null);
  const tries = useApi<Try[]>(me ? "/tryon/tries" : null);
  const [step, setStep] = useState<Step>("home");
  const [who, setWho] = useState<Who>("TWIN");
  const [person, setPerson] = useState<Person | null>(null);
  const [face, setFace] = useState<string | null>(null); // the person's prepared picture, held in memory
  const [ok, setOk] = useState(false);
  const [keep, setKeep] = useState(false);
  const [reading, setReading] = useState<"person" | "garment" | null>(null);
  const [src, setSrc] = useState<Src>("photo");
  const [pieces, setPieces] = useState<OwnPiece[]>([]);
  const [pick, setPick] = useState<{ ownPieceId?: string; variantId?: string } | null>(null);
  const [current, setCurrent] = useState<Try | null>(null);
  const [before, setBefore] = useState(false);
  const [filter, setFilter] = useState<"all" | Who>("all");
  const [busy, setBusy] = useState(false);
  const file = useRef<File | null>(null);
  const closet = useApi<OwnPiece[]>(me && src === "closet" ? "/own" : null);
  const shop = useApi<ShopGarment[]>(me && src === "shop" ? `/tryon/shop?who=${who}` : null);

  // A photo kept from last time is there to use again.
  const kept = studio.data?.person ?? null;
  useEffect(() => {
    if (!kept || person) return;
    setPerson(kept);
    setKeep(true);
    setOk(true);
    void hold(kept.preview).then(setFace, () => undefined);
  }, [kept, person]);

  // Fresh links before the old ones run out.
  const { reload: reloadStudio } = studio;
  const { reload: reloadTries, setData: setTries } = tries;
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") { void reloadStudio(); void reloadTries(); } }, 4 * 60_000);
    return () => clearInterval(id);
  }, [reloadStudio, reloadTries]);

  // The look being made is followed until it is done.
  const follow = current && making(current) ? current.id : null;
  useEffect(() => {
    if (!follow) return;
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const next = await api<Try>(`/tryon/tries/${follow}`).catch(() => null);
      if (!next) return;
      setCurrent((c) => (c?.id === next.id ? next : c));
      if (!making(next)) { void reloadTries(); void reloadStudio(); }
    }, 3000);
    return () => clearInterval(id);
  }, [follow, reloadTries, reloadStudio]);

  const sendPerson = useCallback(async (f: File, keepIt: boolean) => {
    setReading("person");
    try {
      const p = await addPerson(f, keepIt);
      setPerson(p);
      setFace(await hold(p.preview).catch(() => URL.createObjectURL(f)));
      return p;
    } catch (e) {
      toast((e as Error).message);
      file.current = null;
      setPerson(null);
      setFace(null);
      return null;
    } finally {
      setReading(null);
    }
  }, []);

  function choosePhoto(f: File) {
    file.current = f;
    setWho("PHOTO");
    setPerson(null);
    setFace(URL.createObjectURL(f));
    if (ok) void sendPerson(f, keep);
  }
  function tick(next: boolean) {
    setOk(next);
    if (next && file.current && !person) void sendPerson(file.current, keep);
  }
  async function toggleKeep() {
    const next = !keep;
    setKeep(next);
    if (person) await api(`/tryon/person/${person.id}`, { method: "PATCH", json: { kept: next } }).catch(() => setPerson(null));
  }
  async function dropPhoto() {
    if (person) await api(`/tryon/person/${person.id}`, { method: "DELETE" }).catch(() => undefined);
    file.current = null;
    setPerson(null);
    setFace(null);
    setKeep(false);
    setOk(false);
    setWho("TWIN");
    void reloadStudio();
  }

  async function readGarment(f: File) {
    setReading("garment");
    try {
      const r = await addGarment(f);
      setPieces(r.pieces);
      const first = r.pieces.find((p) => p.category !== "set") ?? r.pieces[0];
      setPick(first ? { ownPieceId: first.id } : null);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setReading(null);
    }
  }
  async function retype(id: string, category: (typeof KINDS)[number]) {
    const p = await api<OwnPiece>(`/own/${id}`, { method: "PATCH", json: { category } }).catch((e: Error) => void toast(e.message));
    if (p) setPieces((all) => all.map((x) => (x.id === id ? p : x)));
  }

  const blockedWho = who === "PHOTO" && (!ok || (!person && !file.current));
  async function run(garment = pick) {
    if (who === "PHOTO" && !ok) return void toast(t("tryon.okFirst"));
    if (who === "PHOTO" && !person && !file.current) return void toast(t("tryon.personFirst"));
    if (!garment) return void toast(t("tryon.pickFirst"));
    setBusy(true);
    try {
      let p = person;
      const send = (id?: string) => api<Try>("/tryon/tries", { method: "POST", json: { who, personId: who === "PHOTO" ? id : undefined, ...garment } });
      if (who === "PHOTO" && !p && file.current) p = await sendPerson(file.current, keep);
      if (who === "PHOTO" && !p) return;
      let made: Try;
      try {
        made = await send(p?.id);
      } catch (e) {
        // A photo not kept is removed when its try-on is done: it is sent again from this device.
        if (!(e instanceof ApiError) || e.code !== "PERSON_GONE" || !file.current) throw e;
        p = await sendPerson(file.current, keep);
        if (!p) return;
        made = await send(p.id);
      }
      setCurrent(made);
      setBefore(false);
      setStep("stage");
      setTries((all) => [made, ...(all ?? []).filter((x) => x.id !== made.id)]);
    } catch (e) {
      if (e instanceof ApiError && e.code === "PERSON_GONE") { setPerson(null); setFace(null); toast(t("tryon.personFirst")); } else toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save(x: Try) {
    const saved = !x.saved;
    setCurrent((c) => (c?.id === x.id ? { ...c, saved } : c));
    setTries((all) => all && all.map((y) => (y.id === x.id ? { ...y, saved } : y)));
    await api(`/tryon/tries/${x.id}`, { method: "PATCH", json: { saved } }).catch(() => void reloadTries());
  }
  async function share(x: Try) {
    try {
      const { url } = await api<{ url: string }>(`/tryon/tries/${x.id}/share`, { method: "POST" });
      if (navigator.share) return void navigator.share({ title: x.title, url }).catch(() => undefined);
      await navigator.clipboard.writeText(url);
      toast(t("lib.copied"));
    } catch (e) {
      toast((e as Error).message);
    }
  }
  async function remove(x: Try) {
    setTries((all) => all && all.filter((y) => y.id !== x.id));
    setCurrent(null);
    setStep((s) => (s === "stage" ? "home" : s));
    await api(`/tryon/tries/${x.id}`, { method: "DELETE" }).catch(() => void reloadTries());
  }
  function open(x: Try) {
    setCurrent(x);
    setBefore(false);
    setStep("stage");
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) document.getElementById("stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const twinPic = studio.data?.twin.preview ?? null;
  const personPic = who === "PHOTO" ? face : twinPic;
  const beforePic = current ? current.before ?? (current.who === "PHOTO" ? face : twinPic) : null;
  const all = tries.data ?? [];
  const shown = all.filter((x) => filter === "all" || x.who === filter);
  const show = (s: Step) => (step === s ? "" : "max-lg:hidden");
  const back = () => {
    if (step === "home" || window.matchMedia("(min-width: 1024px)").matches) return router.back();
    setStep(step === "what" ? "who" : "home");
  };

  const left = studio.data && (
    <span className="inline-flex min-h-10 items-center whitespace-nowrap rounded-full bg-fill px-3.5 text-[13px] font-semibold text-accent">{t("tryon.left").replace("{n}", String(studio.data.left))}</span>
  );

  const thumbs = (list: Try[]) => list.map((x) => (
    <button key={x.id} type="button" onClick={() => open(x)} aria-label={`${x.title}, ${t(x.who === "PHOTO" ? "tryon.onPhoto" : "tryon.onTwin")}`} className={`press grid gap-1.5 rounded-[18px] bg-surface-2 p-1.5 pb-2 text-left ${ring(current?.id === x.id)}`}>
      <span className="relative grid aspect-[2/3] place-items-center overflow-hidden rounded-[13px] bg-fill">
        {x.thumb ? <img src={x.thumb} alt="" loading="lazy" className="size-full object-cover" /> : making(x) ? <Spinner /> : <Icon name="x" className="size-5 text-mut" />}
        {x.saved && <span className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-[#1c1714]/55 text-[#fff]"><Icon name="heart" filled className="size-3.5" /></span>}
      </span>
      <span className="block truncate px-1 text-[13px] font-semibold">{x.title}</span>
      <span className="-mt-1 block px-1 text-[12px] text-fg-muted">{t(x.who === "PHOTO" ? "tryon.photo" : "tryon.twin")}</span>
    </button>
  ));

  return (
    <Screen className="pb-10">
      <TopBar back onBack={back} title={step === "who" ? t("tryon.who") : step === "what" ? t("tryon.what") : step === "history" ? t("tryon.mine") : t("tryon.title")} right={left} />
      <main className="grid gap-5 px-4 lg:gap-6 lg:px-0">
        <ErrorNote error={studio.error} onRetry={() => void studio.reload()} />

        {/* Phone: where a visit starts. */}
        <section className={`grid gap-5 lg:hidden ${show("home")}`}>
          <div className="theme-media grid gap-4 rounded-[28px] bg-[radial-gradient(90%_70%_at_50%_0%,#3a2a20_0%,#181513_75%)] p-5 text-[#f5efe8]">
            <div className="mx-auto aspect-[2/3] w-36 overflow-hidden rounded-[20px] bg-[#231f1c]">{twinPic && <img src={twinPic} alt="" className="size-full object-cover" />}</div>
            <div className="grid gap-1 text-center">
              <h2 className="font-display text-[22px] font-bold leading-tight">{t("tryon.hero")}</h2>
              <p className="text-[15px] text-[#cfc6bd]">{t("tryon.heroSub")}</p>
            </div>
            <button type="button" onClick={() => setStep("who")} className="press grad-cta min-h-[52px] rounded-full text-[16px] font-bold">{t("tryon.start")}</button>
          </div>
          {all.length > 0 && (
            <div className="grid gap-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[17px] font-bold">{t("tryon.recent")}</h2>
                <button type="button" onClick={() => setStep("history")} className="press min-h-11 px-1 text-sm font-semibold text-accent">{t("tryon.seeAll")}</button>
              </div>
              <div className="grid grid-cols-3 gap-2.5">{thumbs(all.slice(0, 3))}</div>
            </div>
          )}
        </section>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start lg:gap-6">
          <div className="grid gap-4 lg:gap-5">
            {/* 1. Who wears it */}
            <section aria-labelledby="who-h" className={`${card} grid gap-3.5 ${show("who")}`}>
              <h2 id="who-h" className="hidden text-[17px] font-bold lg:block"><span className="text-accent">1</span>&ensp;{t("tryon.who")}</h2>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" aria-pressed={who === "TWIN"} onClick={() => setWho("TWIN")} className={`press grid justify-items-center gap-2 rounded-[20px] bg-fill p-3 lg:grid-cols-[auto_1fr] lg:items-center lg:justify-items-start lg:gap-3 ${ring(who === "TWIN")}`}>
                  <span className="grid aspect-[2/3] w-24 place-items-center overflow-hidden rounded-[14px] bg-surface lg:w-14">{twinPic ? <img src={twinPic} alt="" className="size-full object-cover" /> : <Spinner />}</span>
                  <span className="grid text-center lg:text-left"><span className="text-[16px] font-bold">{t("tryon.twin")}</span>{studio.data?.twin.size && <span className="text-[13px] text-fg-muted">{studio.data.twin.size}</span>}</span>
                </button>
                <label aria-busy={reading === "person"} className={`press relative grid cursor-pointer justify-items-center gap-2 rounded-[20px] bg-fill p-3 focus-within:outline focus-within:outline-2 focus-within:outline-accent lg:grid-cols-[auto_1fr] lg:items-center lg:justify-items-start lg:gap-3 ${ring(who === "PHOTO")}`}>
                  <span className={`relative grid aspect-[2/3] w-24 place-items-center overflow-hidden rounded-[14px] lg:w-14 ${face ? "bg-surface" : "border-2 border-dashed border-fg-muted/50 text-accent"}`}>
                    {face ? <img src={face} alt="" className="size-full object-cover" /> : <Icon name="camera" className="size-6" />}
                    {reading === "person" && <span className="absolute inset-0 grid place-items-center bg-[#1c1714]/55 text-[#fff]"><Spinner /></span>}
                  </span>
                  <span className="grid text-center lg:text-left"><span className="text-[16px] font-bold">{t("tryon.photo")}</span><span className="text-[13px] leading-snug text-fg-muted">{t(reading === "person" ? "tryon.photoReading" : face ? "tryon.photoChange" : "tryon.photoSub")}</span></span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={t("tryon.photo")} className="sr-only" onClick={(e) => { if (face && who !== "PHOTO") { e.preventDefault(); setWho("PHOTO"); } }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) choosePhoto(f); }} />
                </label>
              </div>
              {who === "PHOTO" && (
                <div className="grid gap-1">
                  <div className="flex flex-wrap items-center gap-x-6">
                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px]"><input type="checkbox" checked={ok} onChange={(e) => tick(e.target.checked)} className="size-[22px] accent-[var(--accent)]" />{t("tryon.ok")}</label>
                    <span className="flex min-h-11 items-center gap-2.5 text-[15px]">
                      <button type="button" role="switch" aria-checked={keep} aria-labelledby="keep-l" onClick={() => void toggleKeep()} className="grid h-11 w-[52px] items-center"><span className={`block h-[30px] w-[52px] rounded-full p-[3px] transition-colors ${keep ? "bg-terra" : "bg-fg-muted/45"}`}><span className={`block size-6 rounded-full bg-[#fff] transition-transform ${keep ? "translate-x-[22px]" : ""}`} /></span></button>
                      <span id="keep-l">{t("tryon.keep")}</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-4">
                    <p className="text-[13px] text-fg-muted">{t(keep ? "tryon.keptNote" : "tryon.onceNote")}</p>
                    {face && <button type="button" onClick={() => void dropPhoto()} className="press min-h-11 text-[13px] font-semibold text-accent">{t("tryon.removePhoto")}</button>}
                  </div>
                </div>
              )}
              <button type="button" onClick={() => (blockedWho ? toast(t(ok ? "tryon.personFirst" : "tryon.okFirst")) : setStep("what"))} aria-disabled={blockedWho} className={`press grad-cta mt-1 min-h-[52px] rounded-full text-[16px] font-bold lg:hidden ${blockedWho ? "opacity-45" : ""}`}>{t("auth.verify")}</button>
            </section>

            {/* 2. What to try */}
            <section aria-labelledby="what-h" className={`${card} grid gap-3.5 ${show("what")}`}>
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <h2 id="what-h" className="hidden text-[17px] font-bold lg:block"><span className="text-accent">2</span>&ensp;{t("tryon.what")}</h2>
                <div className="grid w-full grid-cols-3 gap-1 rounded-full bg-fill p-1 lg:w-auto">
                  {SRC.map((s) => <button key={s.id} type="button" aria-pressed={src === s.id} onClick={() => { setSrc(s.id); setPick(s.id === "photo" && pieces[0] ? { ownPieceId: (pieces.find((p) => p.category !== "set") ?? pieces[0]).id } : null); }} className={`press min-h-11 rounded-full px-4 text-sm font-semibold transition-colors ${src === s.id ? "bg-fg text-surface" : "text-fg"}`}>{t(s.label)}</button>)}
                </div>
              </div>

              {src === "photo" && (pieces.length === 0 ? (
                <label aria-busy={reading === "garment"} className="press grid min-h-[220px] cursor-pointer place-content-center justify-items-center gap-2.5 rounded-[20px] border-2 border-dashed border-fg-muted/50 p-4 text-center focus-within:outline focus-within:outline-2 focus-within:outline-accent">
                  {reading === "garment" ? <Spinner /> : <Icon name="camera" className="size-9 text-accent" />}
                  <span className="text-[17px] font-bold">{t(reading === "garment" ? "bring.readSnap" : "tryon.garmentPhoto")}</span>
                  <span className="text-[13px] text-fg-muted">{t("tryon.garmentSub")}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={t("tryon.garmentPhoto")} className="sr-only" disabled={reading === "garment"} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void readGarment(f); }} />
                </label>
              ) : (
                <div className="grid gap-3">
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2.5">
                    {pieces.map((p) => <Garment key={p.id} on={pick?.ownPieceId === p.id} onPick={() => setPick({ ownPieceId: p.id })} img={p.cutout} title={p.title} />)}
                  </div>
                  {pieces.some((p) => p.id === pick?.ownPieceId && p.category !== "set") && (
                    <div role="group" aria-label={t("tryon.kind")} className="flex flex-wrap gap-1.5">
                      {KINDS.map((k) => { const sel = pieces.find((p) => p.id === pick?.ownPieceId)!; const on = sel.category === k || (k === "top" && sel.category === "t-shirt"); return <button key={k} type="button" aria-pressed={on} onClick={() => void retype(sel.id, k)} className={pill(on)}>{k[0].toUpperCase() + k.slice(1)}</button>; })}
                    </div>
                  )}
                  <button type="button" onClick={() => { setPieces([]); setPick(null); }} className="press min-h-11 justify-self-start text-sm font-semibold text-accent">{t("tryon.changePhoto")}</button>
                </div>
              ))}

              {src === "closet" && (
                <List loading={closet.loading} empty={t("tryon.emptyCloset")} count={closet.data?.length ?? 0}>
                  {(closet.data ?? []).filter((p) => p.cutout).map((p) => <Garment key={p.id} on={pick?.ownPieceId === p.id} onPick={() => setPick({ ownPieceId: p.id })} img={p.cutout} title={p.title} sub={t("tryon.yours")} />)}
                </List>
              )}
              {src === "shop" && (
                <List loading={shop.loading} empty={t("tryon.emptyShop")} count={shop.data?.length ?? 0}>
                  {(shop.data ?? []).map((g) => <Garment key={g.variantId} on={pick?.variantId === g.variantId} onPick={() => setPick({ variantId: g.variantId })} img={g.cutout} title={g.title} sub={rwf(g.priceRwf)} />)}
                </List>
              )}

              <button type="button" onClick={() => void run()} disabled={busy} aria-disabled={!pick || blockedWho} className={`press grad-cta inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full px-10 text-[16px] font-bold lg:justify-self-end ${!pick || blockedWho ? "opacity-45" : ""}`}>{busy ? <Spinner /> : <Icon name="sparkle" className="size-5" />}{t("tryon.go")}</button>
            </section>
          </div>

          {/* The look */}
          <section id="stage" aria-label={t("tryon.title")} className={`grid scroll-mt-24 gap-3 lg:sticky lg:top-24 ${show("stage")}`}>
            <div className="theme-media relative mx-auto aspect-[2/3] w-full max-w-[460px] overflow-hidden rounded-[28px] bg-[radial-gradient(80%_60%_at_50%_30%,#3a2f29_0%,#141110_80%)] text-[#f5efe8] lg:max-h-[calc(100dvh-17rem)] lg:w-auto">
              {current?.status === "DELIVERED" && current.image ? (
                <>
                  <img src={before && beforePic ? beforePic : current.image} alt={before ? t("tryon.before") : `${current.title}, ${t(current.who === "PHOTO" ? "tryon.onPhoto" : "tryon.onTwin")}`} className="size-full object-cover" />
                  {!before && <LightTest src={current.image} stacked={false} />}
                  <div className="absolute inset-x-3 top-3 z-20 flex items-start justify-between gap-2">
                    <span className="grid min-w-0 rounded-[16px] bg-[#1c1714]/55 px-3.5 py-2 backdrop-blur-md"><span className="truncate text-[15px] font-bold">{current.title}</span><span className="text-[12.5px] text-[#e4dbd2]">{t(current.who === "PHOTO" ? "tryon.onPhoto" : "tryon.onTwin")}</span></span>
                    {beforePic && <button type="button" aria-pressed={before} onClick={() => setBefore(!before)} className={`press min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold backdrop-blur-md ${before ? "bg-[#fff] text-[#1c1714]" : "bg-[#1c1714]/55 text-[#fff]"}`}>{t("tryon.before")}</button>}
                  </div>
                </>
              ) : (
                <>
                  {(current ? beforePic ?? personPic : personPic) && <img src={(current ? beforePic ?? personPic : personPic)!} alt="" className={`size-full object-cover ${current ? "opacity-70" : ""}`} />}
                  {current && making(current) && <span aria-hidden className="scan-line absolute inset-x-0" />}
                  <div role="status" aria-live="polite" className="absolute inset-x-3 bottom-3 grid gap-1 rounded-[18px] bg-[#1c1714]/60 px-4 py-3 text-center backdrop-blur-md">
                    {!current ? <span className="text-[14px]">{t("tryon.idle")}</span> : making(current) ? (
                      <><span className="text-[16px] font-bold">{t("tryon.making")}</span><span className="text-[13px] text-[#e4dbd2]">{t("tryon.makingSub")}</span></>
                    ) : (
                      <><span className="text-[15px] font-semibold">{t("tryon.withheld")}</span><button type="button" onClick={() => void run(current.variantId ? { variantId: current.variantId } : { ownPieceId: current.ownPieceId ?? undefined })} className="press mx-auto mt-1 min-h-11 rounded-full bg-[#fff] px-5 text-sm font-semibold text-[#1c1714]">{t("tryon.again")}</button></>
                    )}
                  </div>
                </>
              )}
            </div>

            {current?.status === "DELIVERED" && (
              <div className="mx-auto flex w-full max-w-[460px] flex-wrap gap-2">
                <Act icon="heart" filled={current.saved} on={current.saved} onClick={() => void save(current)}>{t(current.saved ? "tryon.saved" : "tryon.save")}</Act>
                {current.canShare && <Act icon="share" onClick={() => void share(current)}>{t("tryon.share")}</Act>}
                <a href={`/api/tryon/tries/${current.id}/download`} download className="press inline-flex min-h-12 items-center gap-2 rounded-[16px] bg-surface-2 px-4 text-[15px] font-semibold ring-1 ring-inset ring-border"><Icon name="download" className="size-5" />{t("tryon.download")}</a>
                {current.sewBatch && current.who === "TWIN" && <Link href={`/own/${current.sewBatch}?sew=1`} className="press inline-flex min-h-12 items-center gap-2 rounded-[16px] px-4 text-[15px] font-semibold ring-1 ring-inset ring-border"><Icon name="needle" className="size-5" />{t("sew.title")}</Link>}
                {current.product && <Link href={pieceHref(current.product.handle, current.product.id)} className="press inline-flex min-h-12 items-center gap-2 rounded-[16px] px-4 text-[15px] font-semibold ring-1 ring-inset ring-border"><Icon name="bag" className="size-5" />{t("tryon.buy")} · <span className="tabular-nums">{rwf(current.product.priceRwf)}</span></Link>}
                <button type="button" onClick={() => void remove(current)} aria-label={t("tryon.delete")} className="press grid size-12 place-items-center rounded-[16px] text-fg-muted ring-1 ring-inset ring-border hover:text-fg"><Icon name="trash" className="size-5" /></button>
              </div>
            )}
            <div className="mx-auto grid w-full max-w-[460px] grid-cols-2 gap-2.5 lg:hidden">
              <button type="button" onClick={() => setStep("who")} className="press min-h-[52px] rounded-full bg-fill font-bold">{t("tryon.changePerson")}</button>
              <button type="button" onClick={() => setStep("what")} className="press grad-cta min-h-[52px] rounded-full font-bold">{t("tryon.another")}</button>
            </div>
          </section>
        </div>

        {/* Everything tried here */}
        <section aria-labelledby="mine-h" className={`grid gap-3 ${show("history")}`}>
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h2 id="mine-h" className="hidden text-[17px] font-bold lg:block">{t("tryon.mine")}</h2>
            <div className="flex gap-1.5">
              {([["all", "tryon.all"], ["TWIN", "tryon.twin"], ["PHOTO", "tryon.photo"]] as const).map(([id, key]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={pill(filter === id)}>{t(key)}</button>)}
            </div>
          </div>
          <ErrorNote error={tries.error} onRetry={() => void tries.reload()} />
          {shown.length ? <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-[repeat(auto-fill,minmax(132px,1fr))]">{thumbs(shown)}</div> : tries.data && <p className="rounded-[20px] bg-fill px-4 py-6 text-center text-[15px] text-fg-muted">{t("tryon.none")}</p>}
        </section>
      </main>
    </Screen>
  );
}

function Garment({ on, onPick, img, title, sub }: { on: boolean; onPick: () => void; img: string | null; title: string; sub?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onPick} className={`press grid justify-items-center gap-1 rounded-[18px] bg-fill p-2.5 ${ring(on)}`}>
      <span className="grid aspect-square w-full place-items-center overflow-hidden rounded-[12px] bg-surface">{img && <img src={img} alt="" loading="lazy" className="size-[86%] object-contain" />}</span>
      <span className="block w-full truncate text-center text-[14px] font-semibold">{title}</span>
      {sub && <span className="-mt-0.5 block text-[12.5px] tabular-nums text-fg-muted">{sub}</span>}
    </button>
  );
}

function List({ loading, empty, count, children }: { loading: boolean; empty: string; count: number; children: React.ReactNode }) {
  if (loading && !count) return <div className="grid min-h-[160px] place-items-center"><Spinner /></div>;
  if (!count) return <p className="rounded-[20px] bg-fill px-4 py-6 text-center text-[15px] text-fg-muted">{empty}</p>;
  return <div className="grid max-h-[420px] grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2.5 overflow-y-auto p-0.5">{children}</div>;
}

function Act({ icon, filled, on, onClick, children }: { icon: IconName; filled?: boolean; on?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`press inline-flex min-h-12 items-center gap-2 rounded-[16px] bg-surface-2 px-4 text-[15px] font-semibold ring-1 ring-inset ring-border ${on ? "text-accent" : ""}`}>
      <Icon name={icon} filled={filled} className="size-5" />{children}
    </button>
  );
}
