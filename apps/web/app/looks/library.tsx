"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/kit";
import dynamic from "next/dynamic";
const CircleAsk = dynamic(() => import("@/components/circle-ask").then((m) => m.CircleAsk), { ssr: false });
import { ShopperActions } from "@/components/shopper-actions";
import { Chip, ErrorNote, Screen, Sheet, TopBar } from "@/components/ui";
import { WoreIt } from "@/components/wore-it";
import { api, rwf } from "@/lib/api";
import { isRendering, type LibraryLook } from "@/lib/looks";
import { useSession } from "@/lib/session";
import { pieceHref } from "@/lib/site-chrome";
import { useApi } from "@/lib/use-api";
import { OCCASIONS, occasionHref } from "@/lib/occasions";
import type { ShopPage } from "@/lib/shop";

type Show = "all" | "kept" | "shared";

/** Every look the shopper has made, in one place: keep, wear again, download, share or remove. */
export function Library() {
  const { me, loading, t } = useSession();
  const router = useRouter();
  const url = useSearchParams();
  const { data, error, reload, setData } = useApi<LibraryLook[]>(me ? "/looks/library" : null);
  const [show, setShow] = useState<Show>(() => (["kept", "shared"].includes(url.get("show") ?? "") ? (url.get("show") as Show) : "all"));
  const [openId, setOpenId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null); // null = not selecting
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!loading && !me) router.replace("/signin?next=%2Flooks");
  }, [loading, me, router]);
  useEffect(() => {
    if (!data?.some((l) => isRendering(l.status))) return; // looks being made arrive on their own
    const id = setTimeout(() => void reload(), 5000);
    return () => clearTimeout(id);
  }, [data, reload]);
  useEffect(() => {
    if (!sure) return;
    const id = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(id);
  }, [sure]);

  const list = data?.filter((l) => show === "all" || (show === "kept" ? l.saved : l.share));
  const ready = data?.filter((l) => l.status === "DELIVERED" && l.thumb) ?? [];
  const open = data?.find((l) => l.id === openId) ?? null;
  const change = (id: string, p: Partial<LibraryLook>) => setData((d) => d && d.map((l) => (l.id === id ? { ...l, ...p } : l)));

  async function remove(ids: string[]) {
    setBusy(true);
    try {
      await api("/looks/library/remove", { method: "POST", json: { variantIds: ids } });
      setData((d) => d && d.filter((l) => !ids.includes(l.variant.id)));
      setPicked(null);
      setOpenId(null);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
      setSure(false);
    }
  }
  async function keep(l: LibraryLook) {
    change(l.id, { saved: !l.saved });
    try {
      await api(`/looks/library/${l.variant.id}`, { method: "PATCH", json: { saved: !l.saved } });
    } catch (e) {
      change(l.id, { saved: l.saved });
      toast((e as Error).message);
    }
  }
  const pick = (id: string) => { setSure(false); setPicked((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; }); };

  return (
    <Screen className="pb-10">
      <div className="lg:hidden"><TopBar right={<ShopperActions />} /></div>
      <main className="px-4 lg:px-0 lg:pt-8">
        <h1 className="pb-4 pt-1 font-display text-[28px] font-black tracking-[-0.02em] lg:text-[40px]">{t("lib.title")}</h1>
        {(data?.length ?? 0) > 0 && (
          <div className="mb-4 flex items-center gap-2">
            <div role="group" aria-label={t("lib.title")} className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto">
              {([["all", "lib.all"], ["kept", "lib.kept"], ["shared", "lib.public"]] as const).map(([k, label]) => <Chip key={k} active={show === k} onClick={() => setShow(k)}>{t(label)}</Chip>)}
            </div>
            <button type="button" onClick={() => setPicked((p) => (p ? null : new Set()))} aria-pressed={Boolean(picked)} className="press min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold text-accent">{t(picked ? "lib.done" : "lib.select")}</button>
          </div>
        )}
        {/* Two looks or more: one tap from "which one?" to friends voting on WhatsApp, no account needed for them. */}
        {ready.length >= 2 && !picked && (
          <button type="button" onClick={() => setAsk(true)} className="press btn-soft mb-4 flex w-full items-center gap-4 rounded-[22px] p-3 pr-4 text-left">
            <span aria-hidden className="flex shrink-0 -space-x-4 pl-1">
              {ready.slice(0, 3).map((l, i) => <img key={l.id} src={l.thumb!} alt="" className="h-16 w-12 rounded-xl object-cover ring-2 ring-surface-2" style={{ transform: `rotate(${(i - 1) * 6}deg)` }} />)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-bold">{t("why.friends")}</span>
              <span className="block truncate text-sm text-fg-muted">{t("why.friendsSub")}</span>
            </span>
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#25D366] text-[#062b14]"><Icon name="users" className="size-5" /></span>
          </button>
        )}
        {ready[0] && <CircleAsk look={ready[0]} open={ask} onClose={() => setAsk(false)} />}
        <ErrorNote error={error} onRetry={() => void reload()} />
        <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5">
          {!data && !error && Array.from({ length: 6 }, (_, i) => <li key={i} data-skeleton aria-hidden className="skeleton aspect-[2/3] rounded-[22px]" />)}
          {list?.map((l) => {
            const on = picked?.has(l.variant.id);
            return (
              <li key={l.id} className="relative animate-fade">
                <button type="button" disabled={!l.thumb} onClick={() => (picked ? pick(l.variant.id) : setOpenId(l.id))} aria-pressed={picked ? on : undefined} aria-label={`${l.product.title}, ${l.variant.colourName}`} className={`press group relative block w-full overflow-hidden rounded-[22px] bg-fill text-left ${on ? "outline outline-[3px] outline-offset-2 outline-fg" : ""}`}>
                  {l.thumb ? <img src={l.thumb} alt="" loading="lazy" decoding="async" className="aspect-[2/3] w-full object-cover transition-transform duration-700 lg:group-hover:scale-[1.03]" /> : <span role="status" className="skeleton grid aspect-[2/3] place-items-center text-sm font-semibold text-fg-muted">{t("looks.generating")}</span>}
                  {l.thumb && <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-3.5 pb-3 pt-9 text-sm font-semibold text-[#fff]">{l.product.title}</span>}
                  {l.share && <span className="absolute left-2.5 top-2.5 grid size-8 place-items-center rounded-full bg-[#1c1714]/65 text-[#fff]"><Icon name="globe" className="size-4" /><span className="sr-only">{t("lib.public")}</span></span>}
                  {picked && <span aria-hidden className={`absolute right-2.5 top-2.5 grid size-8 place-items-center rounded-full ring-2 ring-white ${on ? "bg-[#1c1714] text-[#fff]" : "bg-black/25 text-transparent"}`}><Icon name="check" className="size-4" /></span>}
                </button>
                {!picked && l.thumb && <button type="button" onClick={() => void keep(l)} aria-pressed={l.saved} aria-label={`${t("looks.save")}: ${l.product.title}`} className="press absolute right-1.5 top-1.5 grid size-11 place-items-center rounded-full text-[#fff] drop-shadow-[0_1px_4px_rgb(0_0_0/.55)]"><Icon name="heart" filled={l.saved} className="size-6" /></button>}
              </li>
            );
          })}
        </ul>
        {data && list?.length === 0 && <Empty filtered={data.length > 0} />}
      </main>

      {picked && picked.size > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 lg:bottom-8">
          <button type="button" disabled={busy} onClick={() => (sure ? void remove([...picked]) : setSure(true))} className={`press inline-flex min-h-[52px] animate-pop items-center gap-2 rounded-full px-7 font-semibold text-[#fff] shadow-e3 ${sure ? "bg-red-600" : "bg-[#1c1714]"}`}>
            <Icon name="trash" className="size-5" /> {t("lib.removeN").replace("{n}", String(picked.size))}{sure ? "?" : ""}
          </button>
        </div>
      )}
      {open && <LookSheet key={open.id} look={open} busy={busy} onClose={() => setOpenId(null)} onChange={(p) => change(open.id, p)} onRemove={() => void remove([open.variant.id])} onKeep={() => void keep(open)} />}
    </Screen>
  );
}

/** One look: the picture, and what can be done with it. */
function LookSheet({ look: l, busy, onClose, onChange, onRemove, onKeep }: { look: LibraryLook; busy: boolean; onClose: () => void; onChange: (p: Partial<LibraryLook>) => void; onRemove: () => void; onKeep: () => void }) {
  const { t } = useSession();
  const [sure, setSure] = useState(false);
  const [working, setWorking] = useState<"link" | "save" | null>(null);

  async function link(on: boolean) {
    setWorking("link");
    try {
      if (on) {
        const share = await api<{ url: string; views: number }>(`/looks/${l.id}/share`, { method: "POST" });
        onChange({ share });
      } else {
        await api(`/looks/${l.id}/share`, { method: "DELETE" });
        onChange({ share: null });
      }
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setWorking(null);
    }
  }
  async function send() {
    if (navigator.share) return void navigator.share({ title: l.product.title, url: l.share!.url }).catch(() => {});
    await navigator.clipboard.writeText(l.share!.url);
    toast(t("lib.copied"));
  }
  async function download() {
    setWorking("save");
    try {
      const r = await fetch(`/api/looks/${l.id}/download`, { credentials: "include" });
      if (!r.ok) throw new Error(t("err.generic" as "lib.download"));
      const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "nyambika-look.jpg";
      const href = URL.createObjectURL(await r.blob());
      Object.assign(document.createElement("a"), { href, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setWorking(null);
    }
  }
  const action = "press flex flex-col items-center gap-2 text-[13px] font-semibold disabled:opacity-50";
  const disc = "grid size-14 place-items-center rounded-full bg-fill";
  return (
    <Sheet open onClose={onClose} title={l.product.title}>
      <div className="relative mx-auto w-fit overflow-hidden rounded-[22px] bg-fill">
        <img src={l.image!} alt={`${l.product.title}, ${l.variant.colourName}`} className="max-h-[46dvh] w-auto object-contain" />
      </div>
      {l.status === "DELIVERED" && <div className="mt-3 flex justify-center"><WoreIt source="LOOK" id={l.id} /></div>}
      <div className="mt-5 grid grid-cols-4 gap-2">
        <Link href={`/mirror/3d?variant=${l.variant.id}`} className={action}><span className={disc}><Icon name="hanger" className="size-6" /></span>{t("lib.wear")}</Link>
        <button type="button" onClick={onKeep} aria-pressed={l.saved} className={action}><span className={disc}><Icon name="heart" filled={l.saved} className={`size-6 ${l.saved ? "text-[#c0392b]" : ""}`} /></span>{t(l.saved ? "looks.saved" : "looks.save")}</button>
        <button type="button" disabled={working === "save"} onClick={() => void download()} className={action}><span className={disc}><Icon name="download" className="size-6" /></span>{t("lib.download")}</button>
        <button type="button" disabled={busy} onClick={() => (sure ? onRemove() : setSure(true))} className={`${action} ${sure ? "text-red-600" : ""}`}><span className={`${disc} ${sure ? "bg-red-600! text-[#fff]" : ""}`}><Icon name="trash" className="size-6" /></span>{t("lib.remove")}{sure ? "?" : ""}</button>
      </div>

      <div className="mt-5 rounded-[22px] bg-fill p-2 pl-4">
        <div className="flex min-h-12 items-center gap-3">
          <Icon name={l.share ? "globe" : "lock"} className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{t("lib.link")}</span>
            <span className="block text-[13px] text-mut">{t(l.share ? "lib.linkOn" : l.canShare ? "lib.linkOff" : "lib.linkMaker")}</span>
          </span>
          {(l.canShare || l.share) && (
            <button type="button" role="switch" aria-checked={Boolean(l.share)} aria-label={t("lib.link")} disabled={working === "link"} onClick={() => void link(!l.share)} className="hit relative h-[34px] w-[58px] shrink-0 rounded-full transition-colors duration-300" style={{ background: l.share ? "#2e7d4f" : "var(--fg-muted)" }}>
              <span className={`absolute left-[3px] top-[3px] size-7 rounded-full bg-[#fff] shadow-e1 transition-transform duration-300 ${l.share ? "translate-x-6" : ""}`} />
            </button>
          )}
        </div>
        {l.share && <button type="button" onClick={() => void send()} className="press mb-1 mt-1 flex min-h-11 w-[calc(100%-8px)] items-center justify-center gap-2 rounded-full bg-fg text-sm font-semibold text-surface"><Icon name="share" className="size-4" /> {t("lib.copy")}</button>}
      </div>

      <Link href={pieceHref(l.maker.handle, l.product.id)} className="press grad-cta mt-4 flex min-h-[52px] items-center justify-center gap-2 rounded-full font-semibold">{t("lib.buy")} <span className="tabular-nums opacity-85">{rwf(l.product.priceRwf)}</span></Link>
    </Sheet>
  );
}

/** Nothing yet: three looks like the ones they will make (AI models, for their gender), and two ways to start. */
function Empty({ filtered }: { filtered: boolean }) {
  const { me, t } = useSession();
  const who = me?.wears === "MEN" ? "men" : me?.wears === "WOMEN" ? "women" : null;
  const { data } = useApi<ShopPage>(filtered ? null : `/shop?worn=1${who ? `&who=${who}` : ""}`);
  const worn = (data?.items ?? []).filter((x) => x.worn).slice(0, 3);
  return (
    <div className="flex flex-col items-center gap-5 py-12 text-center">
      <div aria-hidden className="flex h-48 items-end gap-3">
        {[0, 1, 2].map((i) => {
          const x = worn[i];
          return (
            <span key={i} className={`lib-fan relative block w-24 overflow-hidden rounded-[18px] bg-fill shadow-e2 ${i === 1 ? "h-44" : "h-36"}`} style={{ ["--r" as string]: `${(i - 1) * 6}deg`, ["--d" as string]: `${i * 0.12}s` }}>
              {x?.worn ? <img src={x.worn} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" /> : <Icon name={i === 1 ? "sparkle" : "hanger"} className="absolute inset-0 m-auto size-7 text-fg-muted" />}
            </span>
          );
        })}
      </div>
      <p className="font-display text-xl font-bold">{t(filtered ? "shop.none" : "lib.empty")}</p>
      {!filtered && (
        <>
          <Link href="/mirror/3d" className="press grad-cta inline-flex min-h-[52px] items-center gap-2 rounded-full px-7 font-semibold"><Icon name="hanger" className="size-5" /> {t("nav.try")}</Link>
          <div className="w-full max-w-md pt-2">
            <p className="pb-2 text-sm font-semibold text-fg-muted">{t("try.for")}</p>
            <ul className="flex flex-wrap justify-center gap-2">
              {OCCASIONS.map((k) => <li key={k}><Link href={occasionHref(t(k))} className="press inline-flex min-h-11 items-center rounded-full bg-fill px-4 text-sm font-semibold hover:bg-fill-2">{t(k)}</Link></li>)}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
