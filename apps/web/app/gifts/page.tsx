"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorNote, Screen, TopBar, toast } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

interface Grant { id: string; label: string; link: string; opened: boolean; giver: string; gifts: number }

/**
 * Gift that fits, for the twin's owner: a link for one person, who can then see pieces on this twin and the size that
 * fits, and buy one as a gift. Never the photo, the measurements or the looks. Taken back at any time.
 */
export default function GiftsPage() {
  const { t, me, reload } = useSession();
  const [name, setName] = useState("");
  const nameless = Boolean(me && !me.name?.trim());
  const { data, error, setData } = useApi<Grant[]>("/gift/access");
  const [label, setLabel] = useState("");
  const [failed, setFailed] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  async function grant() {
    setSaving(true);
    setFailed(null);
    try {
      setData(await api<Grant[]>("/gift/access", { method: "POST", json: { label, name: nameless ? name.trim() : undefined } }));
      setLabel("");
      if (nameless) void reload();
    } catch (e) {
      setFailed(e);
    } finally {
      setSaving(false);
    }
  }
  async function revoke(g: Grant) {
    setData((d) => d && d.filter((x) => x.id !== g.id));
    await api(`/gift/access/${g.id}`, { method: "DELETE" }).catch(setFailed);
  }
  async function share(g: Grant) {
    const text = t("gift.shareText").replace("{link}", g.link);
    if (navigator.share) await navigator.share({ text }).catch(() => undefined);
    else await navigator.clipboard.writeText(g.link).then(() => toast(t("own.copied")));
  }

  return (
    <Screen className="pb-12">
      <TopBar back title={t("gift.title")} />
      <main className="mx-auto max-w-xl px-4">
        <div className="flex items-start gap-3 rounded-[22px] bg-fill p-4">
          <Icon name="gift" className="mt-0.5 size-6 shrink-0 text-accent" />
          <p className="text-[15px] leading-snug">{t("gift.how")}</p>
        </div>
        <ul className="mt-3 grid grid-cols-3 gap-2 text-center text-[12.5px] font-semibold text-mut">
          {(["gift.sees1", "gift.sees2", "gift.never"] as const).map((k, i) => (
            <li key={k} className="flex flex-col items-center gap-1.5 rounded-[16px] bg-fill px-2 py-3">
              <Icon name={i === 2 ? "eyeOff" : i === 0 ? "person" : "ruler"} className="size-5" />{t(k)}
            </li>
          ))}
        </ul>

        <form onSubmit={(e) => { e.preventDefault(); void grant(); }} className="mt-6 flex flex-wrap gap-2">
          {nameless && <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoComplete="given-name" aria-label={t("gift.yourName")} placeholder={t("gift.yourName")} className="min-h-12 w-full rounded-full bg-fill px-5 text-[15px] outline-none focus:ring-2 focus:ring-terra" />}
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} required aria-label={t("gift.forWho")} placeholder={t("gift.forWho")} className="min-h-12 min-w-0 flex-1 basis-40 rounded-full bg-fill px-5 text-[15px] outline-none focus:ring-2 focus:ring-terra" />
          <Button type="submit" disabled={saving || !label.trim() || (nameless && !name.trim())}>{t("gift.make")}</Button>
        </form>
        <ErrorNote error={error ?? failed} />

        {data && data.length > 0 && (
          <ul className="mt-6 divide-y divide-line overflow-hidden rounded-[22px] bg-fill">
            {data.map((g) => (
              <li key={g.id} className="flex items-center gap-3 p-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-surface font-bold">{g.label.slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{g.label}</span>
                  <span className="block truncate text-sm text-mut">{g.opened ? (g.gifts ? t("gift.gifts").replace("{n}", String(g.gifts)) : t("gift.opened")) : t("gift.notYet")}</span>
                </span>
                <button type="button" onClick={() => void share(g)} aria-label={`${t("gift.send")} ${g.label}`} className="press grid size-11 place-items-center rounded-full bg-surface"><Icon name="share" className="size-5" /></button>
                <button type="button" onClick={() => void revoke(g)} className="press min-h-11 rounded-full px-3 text-sm font-semibold text-mut hover:text-txt">{t("gift.takeBack")}</button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </Screen>
  );
}
