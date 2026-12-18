"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/kit";
import { Chip, ErrorNote, Screen, Sheet, TopBar } from "@/components/ui";
import { api } from "@/lib/api";
import { type Diary, DIARY_OCCASIONS, type DiaryOccasion, OCC_KEY, resetWorn, type WearEntry } from "@/lib/diary";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

const at = (day: string) => new Date(`${day}T12:00:00Z`);

/**
 * Look diary: a private timeline of what was worn, when, where and with whom. Before an event of a kind already in
 * the diary, one line: what was worn last time, and something else to try.
 */
export default function DiaryPage() {
  const { me, t, locale } = useSession();
  const { data, error, reload, setData } = useApi<Diary>(me ? "/diary" : null);
  const [only, setOnly] = useState<DiaryOccasion | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const used = useMemo(() => DIARY_OCCASIONS.filter((o) => data?.entries.some((e) => e.occasion === o)), [data]);
  const months = useMemo(() => {
    const list = (data?.entries ?? []).filter((e) => !only || e.occasion === only);
    const by = new Map<string, WearEntry[]>();
    for (const e of list) by.set(e.day.slice(0, 7), [...(by.get(e.day.slice(0, 7)) ?? []), e]);
    return [...by];
  }, [data, only]);
  const coming = data?.upcoming.filter((u) => u.hint) ?? [];
  const open = data?.entries.find((e) => e.id === openId) ?? null;
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => at(d).toLocaleDateString(locale === "rw" ? "en-GB" : locale, { timeZone: "UTC", ...o });

  function change(e: WearEntry) {
    setData((d) => d && { ...d, entries: d.entries.map((x) => (x.id === e.id ? e : x)).sort((a, b) => b.day.localeCompare(a.day)) });
  }

  return (
    <Screen className="pb-16">
      <TopBar back title={t("diary.title")} />
      <main className="mx-auto max-w-xl px-4">
        <ErrorNote error={error} onRetry={() => void reload()} />

        {coming.map((u) => (
          <Link key={u.eventId} href={`/wardrobe/events/${u.eventId}`} className="press mb-4 flex items-center gap-3 rounded-[22px] bg-[#f5e3d6] p-2 pr-4 text-[#4a2410]">
            <span className="flex shrink-0 -space-x-3">
              {[u.hint!.last.image, u.hint!.suggest?.image].filter(Boolean).map((src, i) => <img key={i} src={src!} alt="" className="size-12 rounded-full bg-surface object-cover object-top ring-2 ring-[#f5e3d6]" />)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-bold">{u.title} · {fmt(u.day, { weekday: "short", day: "numeric", month: "short" })}</span>
              <span className="line-clamp-2 block text-sm leading-snug">{u.hint!.text}</span>
            </span>
            <Icon name="chevron" className="size-4 shrink-0" />
          </Link>
        ))}

        {used.length > 1 && (
          <div role="group" aria-label={t("diary.where")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            <Chip active={!only} onClick={() => setOnly(null)}>{t("diary.all")}</Chip>
            {used.map((o) => <Chip key={o} active={only === o} onClick={() => setOnly(only === o ? null : o)}>{t(OCC_KEY[o])}</Chip>)}
          </div>
        )}

        {months.map(([month, list]) => (
          <section key={month} aria-label={fmt(`${month}-15`, { month: "long", year: "numeric" })} className="mt-5">
            <h2 className="sticky top-[calc(env(safe-area-inset-top)+52px)] z-10 -mx-4 bg-bg/90 px-4 py-1.5 text-sm font-bold text-mut backdrop-blur">{fmt(`${month}-15`, { month: "long", year: "numeric" })}</h2>
            <ol className="mt-1 grid gap-2">
              {list.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setOpenId(e.id)} className="press flex w-full items-center gap-3 rounded-[20px] p-1.5 text-left hover:bg-fill">
                    <span className="grid w-11 shrink-0 justify-items-center leading-none">
                      <span className="text-[11px] font-semibold uppercase text-mut">{fmt(e.day, { weekday: "short" })}</span>
                      <span className="mt-1 font-display text-[22px] font-bold tabular-nums">{at(e.day).getUTCDate()}</span>
                    </span>
                    <span className="relative h-[72px] w-14 shrink-0 overflow-hidden rounded-[14px] bg-fill">
                      {e.image ? <img src={e.image} alt="" loading="lazy" className="size-full object-cover object-top" /> : <Icon name="hanger" className="absolute inset-0 m-auto size-6 text-mut" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{e.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-mut">
                        {e.pieces.slice(0, 3).map((p, i) => p.colourHex && <span key={i} aria-hidden className="size-3 rounded-full ring-1 ring-line" style={{ background: p.colourHex }} />)}
                        {e.occasion && <span className="rounded-full bg-fill px-2 py-0.5 font-semibold text-txt">{t(OCC_KEY[e.occasion])}</span>}
                        {e.withWhom && <span className="inline-flex min-w-0 items-center gap-1"><Icon name="people" className="size-3.5 shrink-0" /><span className="truncate">{e.withWhom}</span></span>}
                      </span>
                    </span>
                    <Icon name="chevron" className="size-4 shrink-0 text-mut" />
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ))}

        {data && !data.entries.length && (
          <div className="mt-14 grid justify-items-center gap-3 text-center">
            <span className="grid size-16 place-items-center rounded-full bg-fill"><Icon name="diary" className="size-8 text-accent" /></span>
            <p className="font-display text-xl font-bold">{t("diary.empty")}</p>
            <p className="max-w-xs text-sm text-mut">{t("diary.emptyHow")}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Link href="/morning" className="press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-fill px-4 text-sm font-semibold"><Icon name="sunrise" className="size-4" /> {t("morning.title")}</Link>
              <Link href="/closet" className="press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-fill px-4 text-sm font-semibold"><Icon name="hanger" className="size-4" /> {t("own.closet")}</Link>
              <Link href="/looks" className="press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-fill px-4 text-sm font-semibold"><Icon name="image" className="size-4" /> {t("diary.looks")}</Link>
            </div>
          </div>
        )}
        {!data && !error && <div className="mt-6 grid gap-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-[84px] rounded-[20px]" />)}</div>}
      </main>

      {open && <EntrySheet key={open.id} entry={open} onClose={() => setOpenId(null)} onChange={change} onRemove={() => { setData((d) => d && { ...d, entries: d.entries.filter((x) => x.id !== open.id) }); setOpenId(null); resetWorn(); }} />}
    </Screen>
  );
}

/** One day: when, what kind of day, with whom; or take it out of the diary. */
function EntrySheet({ entry: e, onClose, onChange, onRemove }: { entry: WearEntry; onClose: () => void; onChange: (e: WearEntry) => void; onRemove: () => void }) {
  const { t } = useSession();
  const [who, setWho] = useState(e.withWhom ?? "");
  const [sure, setSure] = useState(false);

  async function save(p: { day?: string; occasion?: DiaryOccasion | null; withWhom?: string | null }) {
    onChange({ ...e, ...p } as WearEntry);
    try {
      onChange(await api<WearEntry>(`/diary/${e.id}`, { method: "PATCH", json: p }));
      if (p.day) resetWorn();
    } catch (err) {
      toast((err as Error).message);
      onChange(e);
    }
  }
  async function remove() {
    try {
      await api(`/diary/${e.id}`, { method: "DELETE" });
      onRemove();
    } catch (err) {
      toast((err as Error).message);
    }
  }

  return (
    <Sheet open onClose={onClose} title={e.title}>
      {e.image && (
        <div className="mx-auto w-fit overflow-hidden rounded-[22px] bg-fill">
          <img src={e.image} alt={e.title} className="max-h-[34dvh] w-auto object-contain" />
        </div>
      )}
      <div className="mt-5 grid gap-4">
        <label className="flex items-center gap-3">
          <Icon name="calendar" className="size-5 shrink-0 text-mut" />
          <span className="flex-1 text-[15px] font-semibold">{t("diary.when")}</span>
          <input type="date" value={e.day} max={new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10)} onChange={(x) => x.target.value && void save({ day: x.target.value })} className="min-h-11 rounded-[12px] bg-fill px-3 text-[15px] font-semibold" />
        </label>
        <div>
          <p className="flex items-center gap-3 text-[15px] font-semibold"><Icon name="pin" className="size-5 text-mut" /> {t("diary.where")}</p>
          <div role="radiogroup" aria-label={t("diary.where")} className="mt-2 flex flex-wrap gap-2 pl-8">
            {DIARY_OCCASIONS.map((o) => (
              <button key={o} type="button" role="radio" aria-checked={e.occasion === o} onClick={() => void save({ occasion: e.occasion === o ? null : o })} className={`press min-h-10 rounded-full px-4 text-sm font-semibold ${e.occasion === o ? "bg-fg text-surface" : "bg-fill"}`}>
                {t(OCC_KEY[o])}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-3">
          <Icon name="people" className="size-5 shrink-0 text-mut" />
          <span className="sr-only">{t("diary.with")}</span>
          <input value={who} maxLength={80} placeholder={t("diary.with")} onChange={(x) => setWho(x.target.value)} onBlur={() => who.trim() !== (e.withWhom ?? "") && void save({ withWhom: who.trim() || null })} className="min-h-12 flex-1 rounded-[14px] bg-fill px-4 text-[15px]" />
        </label>
      </div>
      <button type="button" onClick={() => (sure ? void remove() : setSure(true))} className={`press mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold ${sure ? "bg-red-600 text-[#fff]" : "bg-fill text-red-600"}`}>
        <Icon name="trash" className="size-4" /> {t("diary.remove")}{sure ? "?" : ""}
      </button>
    </Sheet>
  );
}
