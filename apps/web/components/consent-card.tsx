"use client";

import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/kit";
import { useSession } from "@/lib/session";

/** A yes to keeping something private. Always the shopper's own tap, never on by default. Words default to the twin's. */
/** `call` (a number that changes) draws the eye to the switch: a shake and a ring, when an action waits on it. */
export function ConsentCard({ consent, setConsent, title, about, label = "I consent to creating my private twin", call = 0 }: { consent: boolean; setConsent: (v: boolean) => void; title?: string; about?: string; label?: string; call?: number }) {
  const { t } = useSession();
  return (
    <div key={call} className={`glass flex items-center gap-2 rounded-3xl p-4 transition-shadow ${call && !consent ? "animate-shake outline-2 outline-offset-2 outline-terra [outline-style:solid]" : ""}`}>
      <label className="flex flex-1 cursor-pointer items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-gold" aria-hidden><Icon name="lock" className="size-5" /></span>
        <span className="flex-1 text-sm font-bold">{title ?? t("mirror.consentTitle")}</span>
        <input type="checkbox" role="switch" autoFocus={Boolean(call && !consent)} checked={consent} onChange={(e) => setConsent(e.target.checked)} className="peer sr-only" aria-label={label} />
        <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gold ${consent ? "bg-[#0f8a5f]" : "bg-fg/20"}`}>
          <span className={`absolute top-0.5 size-6 rounded-full bg-[#fff] shadow transition-all ${consent ? "left-[22px]" : "left-0.5"}`} />
        </span>
      </label>
      <InfoTip label={`About: ${title ?? "your private twin"}`}>{about ?? t("mirror.consentBody")}</InfoTip>
    </div>
  );
}
