"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { waLink, type MakerSpace } from "@/lib/maker";
import { useSession } from "@/lib/session";
import { askSignIn } from "@/lib/auth-ask";
import { track, trackOnce } from "@/lib/track";
import type { ShowCard as ShowCardData } from "@/lib/vr";
import { Icon } from "@/components/icons";

/** Showroom, follow and WhatsApp: one row, the showroom first. */
export function MakerActions({ maker, showroom }: { maker: MakerSpace; showroom: boolean }) {
  const { me, t } = useSession();
  const [following, setFollowing] = useState(maker.following);
  // E30: share links carry ?src=… (WhatsApp status, QR card, broadcast…) → traffic sources in Insights.
  useEffect(() => trackOnce(`maker:${maker.id}`, "maker_space_viewed", { pageId: maker.id, source: new URLSearchParams(window.location.search).get("src")?.slice(0, 24) ?? undefined }), [maker.id]);
  async function follow() {
    if (!me && !(await askSignIn("Sign in to follow"))) return;
    const r = await api<{ following: boolean }>(`/pages/${maker.id}/follow`, { method: "POST" });
    setFollowing(r.following);
    navigator.vibrate?.(8);
  }
  const followLabel = following ? t("maker.following") : t("maker.follow");
  const round = "press grid size-12 shrink-0 place-items-center rounded-full";
  return (
    <div className="mt-3 flex shrink-0 items-center gap-2 lg:mt-0">
      {showroom && (
        <Link href={`/m/${maker.handle}/showroom`} className="press grad-cta inline-flex min-h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-7 font-semibold">
          <Icon name="play" filled className="size-4" /> {t("maker.enterShowroom")}
        </Link>
      )}
      <button type="button" onClick={() => void follow()} aria-pressed={following} aria-label={`${followLabel} ${maker.name}`} title={followLabel} className={`${round} ${following ? "bg-fg text-surface" : "bg-fill"}`}>
        <Icon name="heart" filled={following} className="size-5" />
      </button>
      <a href={waLink(maker.whatsapp, `Muraho ${maker.name}!`)} target="_blank" rel="noreferrer" onClick={() => track("maker_contacted", { pageId: maker.id, channel: "whatsapp" })} aria-label={`${t("maker.chat")} with ${maker.name} on WhatsApp`} title={t("maker.chat")} className={`${round} bg-fill`}>
        <Icon name="chat" className="size-5" />
      </a>
    </div>
  );
}

/** Upcoming or live fashion show: countdown, RSVP in place, and a link to the show. */
export function ShowCard({ show, handle }: { show: ShowCardData; handle: string }) {
  const { me, t } = useSession();
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  const [going, setGoing] = useState(false);
  const [busy, setBusy] = useState(false);
  // The cover is a full photo shown at 48 px: fetch it after the page's load event so it never delays first load.
  const [afterLoad, setAfterLoad] = useState(false);
  useEffect(() => {
    if (document.readyState === "complete") return setAfterLoad(true);
    const on = () => setAfterLoad(true);
    window.addEventListener("load", on, { once: true });
    return () => window.removeEventListener("load", on);
  }, []);
  const href = `/m/${handle}/shows/${show.id}`;
  const isLive = show.phase === "LIVE";
  const start = new Date(show.startsAt).getTime();

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!me || isLive) return;
    let live = true;
    void api<{ going: boolean }>(`/vr/public/shows/${show.id}`).then((s) => live && setGoing(Boolean(s.going))).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [me, show.id, isLive]);

  async function rsvp() {
    if (!me) return router.push(`/signin?next=${encodeURIComponent(`/m/${handle}`)}`);
    setBusy(true);
    try {
      const r = await api<{ going: boolean }>(`/vr/shows/${show.id}/rsvp`, { method: "POST", json: { going: !going } });
      setGoing(r.going);
      navigator.vibrate?.(12);
    } finally {
      setBusy(false);
    }
  }

  const left = now == null ? null : Math.max(0, start - now);
  const parts = left == null ? null : [Math.floor(left / 86400000), Math.floor((left % 86400000) / 3600000), Math.floor((left % 3600000) / 60000), Math.floor((left % 60000) / 1000)];
  const when = new Date(show.startsAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kigali" });

  return (
    <section aria-label={`${t("vr.fashionShow")}: ${show.title}`} className="mt-5 px-4 lg:px-0">
      <div className="theme-media relative flex items-center gap-3 overflow-hidden rounded-[22px] bg-ink-2 p-2.5 text-txt">
        <Link href={href} className="press flex min-w-0 flex-1 items-center gap-3">
          {show.cover && afterLoad ? <img src={show.cover} alt="" loading="lazy" decoding="async" className="size-12 shrink-0 rounded-[14px] object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-white/10"><Icon name="play" className="size-6" /></span>}
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.14em]">
              {isLive ? <span className="inline-flex items-center gap-1 rounded-full bg-terra px-2 py-0.5 text-white"><span className="size-1.5 animate-pulse rounded-full bg-white motion-reduce:animate-none" />{t("vr.live")}</span> : <span className="text-gold">{t("vr.fashionShow")}</span>}
            </span>
            <span className="mt-0.5 block truncate font-bold">{show.title}</span>
            {isLive ? (
              <span className="block truncate text-xs text-mut">{t("vr.watchNow")}</span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-mut">
                <span className="truncate">{when}</span>
                {parts && (
                  <span role="timer" className="shrink-0 font-semibold tabular-nums text-txt" aria-label={`Starts in ${parts[0]} days ${parts[1]} hours ${parts[2]} minutes`} suppressHydrationWarning>
                    · {parts[0] > 0 ? `${parts[0]}d ` : ""}{String(parts[1]).padStart(2, "0")}:{String(parts[2]).padStart(2, "0")}:{String(parts[3]).padStart(2, "0")}
                  </span>
                )}
              </span>
            )}
          </span>
        </Link>
        {isLive ? (
          <Link href={href} className="press grad-cta inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-bold"><Icon name="play" className="size-4" /> Watch</Link>
        ) : (
          <button type="button" onClick={() => void rsvp()} disabled={busy} aria-pressed={going} className={`press inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-bold disabled:opacity-60 ${going ? "bg-white/12 text-txt" : "bg-white text-[#0b0a0f]"}`}>
            <Icon name={going ? "check" : "bell"} className="size-4" /> {going ? t("maker.going") : t("maker.rsvp")}
          </button>
        )}
      </div>
    </section>
  );
}
