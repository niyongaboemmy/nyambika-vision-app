"use client";

import { sizePrefill, type Fit } from "@nyambika/contracts/tailor-data";
import { useState } from "react";
import { ShaperPanel, ShaperStage, usePerson } from "@/components/body-editor";
import { ConsentCard } from "@/components/consent-card";
import { Icon } from "@/components/icons";
import { Button, ErrorNote, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { savePhoto } from "@/lib/twin-photo";
import { photograph, type BodyCm } from "@/lib/virtual-person";

/** A twin without a photo: a realistic virtual person with the shopper's look, shape, size and fit. */
export function DesignTwin({ onMade, onBack }: { onMade: () => Promise<void>; onBack: () => void }) {
  const { me, locale, t } = useSession();
  const gender = me?.wears ?? "WOMEN";
  const [who, setWho] = usePerson(gender);
  const first = () => ({ ...(sizePrefill(gender).M as BodyCm), shoulderCm: undefined, inseamCm: undefined });
  const [m, setM] = useState<BodyCm>(first);
  const [fit, setFit] = useState<Fit>(me?.fit ?? "REGULAR");
  const [active, setActive] = useState<Parameters<typeof ShaperStage>[0]["active"]>(null);
  const [consent, setConsent] = useState(false);
  const [call, setCall] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function create() {
    if (!consent) return setCall((n) => n + 1); // the switch says why, rather than a button that does nothing
    setBusy(true);
    setError(null);
    try {
      await savePhoto({ ...(await photograph(who, m, gender)), virtual: true }, locale);
      const measurements = Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined));
      await api("/measurements", { method: "PUT", json: { measurements, consent: true, source: "MANUAL" } });
      if (fit !== (me?.fit ?? "REGULAR")) await api("/auth/me", { method: "PATCH", json: { fit } });
      navigator.vibrate?.(12);
      await onMade();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  return (
    <main className="grid animate-slide-in grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start md:gap-8 md:px-6 lg:gap-14 lg:px-0">
      <div className="min-w-0 md:sticky md:top-24">
        <ShaperStage m={m} set={setM} who={who} gender={gender} active={active} onActive={setActive} className="h-[50dvh] min-h-[340px] rounded-[28px] shadow-e2 md:h-[clamp(460px,calc(100dvh-200px),820px)]">
          <button type="button" onClick={() => setM(first())} aria-label={t("tw.reset")} title={t("tw.reset")} className="press absolute bottom-3 right-3 grid size-11 place-items-center rounded-full bg-[#fff]/90 text-[#1c1714] shadow-e1"><Icon name="rotate" className="size-[18px]" /></button>
          {busy && <span role="status" aria-label="Creating your twin" className="tw-sheen rounded-[28px]" />}
        </ShaperStage>
      </div>
      <div className="min-w-0 max-w-[560px] space-y-5 max-md:max-w-none">
        <h2 className="font-display text-2xl font-bold tracking-[-0.02em] max-md:hidden lg:text-[34px]">{t("tw.design")}</h2>
        <ShaperPanel m={m} set={setM} gender={gender} who={who} setWho={setWho} fit={fit} setFit={setFit} onActive={setActive} />
        <ConsentCard call={call} consent={consent} setConsent={setConsent} title="Keep my twin and size, encrypted" about="Your virtual twin and measurements are stored encrypted, only for your try-ons and size advice. Delete them any time." label="I consent to storing my virtual twin and measurements" />
        <ErrorNote error={error} />
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
          <Button variant="glass" onClick={onBack} disabled={busy}>{t("common.back")}</Button>
          <Button disabled={busy} onClick={() => void create()}>{busy ? <Spinner /> : <><Icon name="sparkle" className="size-5" /> {t("tw.create")}</>}</Button>
        </div>
      </div>
    </main>
  );
}
