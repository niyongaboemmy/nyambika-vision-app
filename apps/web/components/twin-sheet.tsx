"use client";

import { suitsShopper, type Audience } from "@nyambika/contracts/audience";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ConsentCard } from "@/components/consent-card";
import { Icon } from "@/components/icons";
import { ErrorNote, Sheet } from "@/components/ui";
import { GenderPicker } from "@/components/gender-picker";
import { withReturn } from "@/lib/nav";
import { useSession } from "@/lib/session";
import { CHECK_LABEL, checkPhoto, savePhoto, type CheckedPhoto } from "@/lib/twin-photo";

/**
 * Everything needed before a garment can be shown on the shopper, on the page they are on: which garments they wear,
 * their yes, and one photo. A good photo saves itself; the caller sees `me.hasTwin` and carries on.
 */
export function TwinSheet({ audience, onClose }: { audience: Audience; onClose: () => void }) {
  const { me, t, locale, reload } = useSession();
  const [consent, setConsent] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [photo, setPhoto] = useState<CheckedPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => () => { if (shown) URL.revokeObjectURL(shown); }, [shown]);

  const suits = suitsShopper(audience, me?.wears);
  const ready = consent && Boolean(me?.wears) && suits;

  async function use(file: File) {
    setShown(URL.createObjectURL(file));
    setPhoto(null);
    setError(null);
    setBusy(true);
    try {
      const p = await checkPhoto(file);
      setPhoto(p);
      if (p.ok) {
        await savePhoto(p, locale);
        await reload();
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const failed = photo && !photo.ok ? Object.entries(photo.checks).filter(([, c]) => !c.pass) : [];
  return (
    <Sheet open onClose={() => !busy && onClose()} title={suits ? t("twin3d.tryIn3d") : t(audience === "MEN" ? "err.audience.men" : "err.audience.women")}>
      <div className="space-y-4 pb-1">
        {!me?.wears && <GenderPicker />}
        {!suits && <OwnPieces />}
        {me?.wears && !me.hasTwin && suits && (
          <>
            {shown ? (
              <div className="relative mx-auto h-[min(38dvh,320px)] w-fit animate-pop overflow-hidden rounded-md bg-fill">
                <img src={shown} alt="Your photo" className="h-full w-auto" />
                {busy && <span role="status" aria-label="Checking your photo" className="tw-sheen" />}
              </div>
            ) : (
              <ConsentCard consent={consent} setConsent={setConsent} />
            )}
            {failed.length > 0 && (
              <ul className="space-y-2 text-[15px]">
                {failed.map(([k, c]) => (
                  <li key={k} className="flex items-start gap-2"><Icon name="x" className="mt-px size-[18px] shrink-0 text-terra" /><span><b className="font-semibold">{CHECK_LABEL[k] ?? k}</b><span className="block text-[13px] text-mut">{c.note}</span></span></li>
                ))}
              </ul>
            )}
            <ErrorNote error={error} />
            <label className={`grad-cta flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-5 font-semibold text-[#fff] transition-opacity focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-gold ${!ready || busy ? "pointer-events-none opacity-50" : "press cursor-pointer"}`}>
              <Icon name="camera" className="size-5" /> {busy ? "Checking…" : shown ? "Another photo" : "Add my photo"}
              <input type="file" accept="image/*" className="sr-only" disabled={!ready || busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void use(f); }} />
            </label>
            <Link href={withReturn("/mirror?design=1")} className="press flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-5 font-semibold ring-1 ring-inset ring-line hover:bg-fill"><Icon name="sparkle" className="size-5 text-gold" /> No photo? Design a twin</Link>
            <p className="text-center text-sm text-mut">Head to feet · even light</p>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** A piece cut for someone else can be bought, not tried on: the way to what they can try. */
export function OwnPieces({ className = "" }: { className?: string }) {
  const { me, t } = useSession();
  return (
    <Link href="/mirror/3d" className={`press flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-fg px-5 font-semibold text-surface ${className}`}>
      <Icon name="hanger" className="size-5" /> {t("wears.mine")}
    </Link>
  );
}
