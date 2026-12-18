"use client";

import { LOCALES, type Locale } from "@nyambika/i18n";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { SignInFlow } from "@/components/signin-flow";
import { Screen, Sheet, TopBar } from "@/components/ui";
import { api } from "@/lib/api";
import { onWoman, type ShopItem, type ShopPage } from "@/lib/shop";
import { safeReturn } from "@/lib/nav";
import { useReturn } from "@/lib/use-nav";
import { useSession } from "@/lib/session";

const LABELS: Record<Locale, string> = { rw: "Kinyarwanda", en: "English", fr: "Français", sw: "Kiswahili (beta)" };

/**
 * Full-page sign in: deep links, guards on signed-in-only screens and the Muse header. Most flows now sign in on a
 * sheet over the current screen instead (lib/auth-ask.ts); both share SignInFlow. `next` is same-site only.
 */
function SignIn() {
  const { t } = useSession();
  const router = useRouter();
  const back = useReturn();
  const search = useSearchParams();
  const next = safeReturn(search.get("next")) ?? "/";
  const [offer, setOffer] = useState(false);
  async function proceed({ invite }: { invite: string }) {
    // Pilot invite entered at sign-in: redeem it on the join screen (which explains any problem).
    if (invite && !next.startsWith("/join")) return router.replace(`/join/${encodeURIComponent(invite)}`);
    // A new account with nowhere to be goes on to make its twin; anyone in the middle of something goes back to it.
    if (next === "/") {
      const me = await api<{ user: { wears: string | null; hasTwin?: boolean } | null }>("/auth/me").catch(() => null);
      if (me?.user && !me.user.wears && !me.user.hasTwin) return router.replace("/mirror?new=1");
    }
    back(next);
  }

  // Once OTP has proven the phone, the passkey offer gets the whole screen. One tree either way, so SignInFlow keeps its step.
  return (
    <Screen>
      {!offer && (
        <div className="on-photo absolute inset-x-0 top-0 z-20 lg:hidden"><TopBar back={next} right={<Language />} /></div>
      )}
      <main className={offer ? "flex min-h-dvh flex-col justify-center px-6 lg:mx-auto lg:min-h-[80dvh] lg:max-w-[480px]" : "lg:grid lg:min-h-[calc(100dvh-96px)] lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-16 lg:py-6"}>
        {!offer && <SignInLooks />}
        <div className={offer ? "contents" : "relative z-10 mx-auto -mt-8 w-full max-w-[560px] rounded-t-[32px] bg-[var(--surface)] px-5 pb-8 pt-7 lg:mt-0 lg:max-w-[460px] lg:rounded-none lg:bg-transparent lg:p-0"}>
          {!offer && (
            <div className="mb-5 flex items-start justify-between gap-4 lg:mb-8">
              <h1 className="text-balance font-display text-[30px] font-black leading-[1.05] tracking-[-0.03em] lg:text-[52px]">{t("auth.short")}</h1>
              <span className="hidden lg:block"><Language /></span>
            </div>
          )}
          <SignInFlow onDone={(r) => void proceed(r)} initialInvite={search.get("invite") ?? ""} onPasskeyOffer={() => setOffer(true)} />
        </div>
      </main>
    </Screen>
  );
}

/** Women and men in real try-ons, one after the other, each with the garment it was made from. */
function SignInLooks() {
  const { t } = useSession();
  const [looks, setLooks] = useState<ShopItem[]>([]);
  const [at, setAt] = useState(0);
  useEffect(() => {
    void Promise.all(["women", "men"].map((w) => api<ShopPage>(`/shop?who=${w}&worn=1`))).then(([f, m]) => setLooks([0, 1, 2].flatMap((i) => [f.items.filter((x) => onWoman(x.worn))[i], m.items.filter((x) => !onWoman(x.worn))[i]]).filter(Boolean)), () => {});
  }, []);
  useEffect(() => {
    if (looks.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => !document.hidden && setAt((i) => (i + 1) % looks.length), 4200);
    return () => clearInterval(id);
  }, [looks.length]);
  const now = looks[at];
  return (
    <div className="relative h-[46dvh] overflow-hidden bg-[#e4ddd4] lg:h-[min(780px,calc(100dvh-120px))] lg:rounded-[40px]">
      <img src="/tryon/model-women.webp" alt="" className="absolute inset-0 size-full object-cover object-top" />
      {looks.map((x, i) => Math.abs(i - at) <= 1 || i === 0 ? <img key={x.variantId} src={x.worn!} alt="" decoding="async" className={`absolute inset-0 size-full object-cover object-top transition-[opacity,scale] duration-1000 ${i === at ? "scale-100 opacity-100" : "scale-[1.05] opacity-0"}`} /> : null)}
      <span className="absolute bottom-12 left-5 rounded-full bg-[#1c1714]/55 px-3 py-1 text-xs font-semibold text-[#fff] backdrop-blur-md lg:bottom-auto lg:left-6 lg:top-6">{t("home.aiModel")}</span>
      {now?.cutout && (
        <span key={now.variantId} className="absolute bottom-12 right-5 grid size-[84px] animate-pop place-items-center rounded-[24px] bg-[#fff]/90 p-2 shadow-e3 backdrop-blur-md lg:bottom-6 lg:left-6 lg:right-auto lg:size-32 lg:p-3"><img src={now.cutout} alt="" className="size-full object-contain" /></span>
      )}
    </div>
  );
}

/** The language, one tap away instead of four buttons in the way. */
function Language() {
  const { t, locale, setLocale } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${t("auth.lang")}: ${LABELS[locale]}`} className="press glass inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold uppercase"><Icon name="globe" className="size-[18px]" /> {locale}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("auth.lang")}>
        <div role="radiogroup" aria-label={t("auth.lang")} className="space-y-1 pb-2">
          {LOCALES.map((l) => <button key={l} type="button" role="radio" aria-checked={l === locale} onClick={() => { setLocale(l); setOpen(false); }} className={`press flex min-h-[52px] w-full items-center justify-between rounded-full px-5 text-left font-semibold ${l === locale ? "bg-fill" : ""}`}>{LABELS[l]}{l === locale && <Icon name="check" className="size-5" />}</button>)}
        </div>
      </Sheet>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <SignIn />
    </Suspense>
  );
}
