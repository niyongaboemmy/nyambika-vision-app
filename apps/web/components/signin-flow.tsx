"use client";

import { readPhone, type RegionCode } from "@nyambika/contracts/region-data";
import { useEffect, useRef, useState } from "react";
import { CodeField, PhoneField } from "@/components/phone-field";
import { PasskeyOffer, PasskeySignInButton } from "@/components/passkeys";
import { Button, ErrorNote, Spinner } from "@/components/ui";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { haptic } from "@/lib/native";
import { offerDismissed, passkeysSupported } from "@/lib/passkeys";
import { savedCountry } from "@/lib/region";
import { useSession } from "@/lib/session";

/**
 * Phone → code → (passkey offer): the sign-in steps, shared by the /signin page and the in-place sign-in sheet
 * (navigation pass). `onDone` runs once the session is loaded; the caller decides where that leads (the page
 * returns to `next`, the sheet resumes the action that asked). Filled iOS fields on theme tokens, so it reads right
 * on the aurora page and on a cream / charcoal sheet.
 */
export function SignInFlow({ onDone, initialInvite = "", allowInvite = true, onPasskeyOffer }: { onDone: (r: { invite: string }) => void; initialInvite?: string; allowInvite?: boolean; /** The passkey offer is showing (the page gives it the whole screen). */ onPasskeyOffer?: () => void }) {
  const { t, locale, reload } = useSession();
  const [invite, setInvite] = useState(initialInvite);
  const [other, setOther] = useState(Boolean(initialInvite)); // passkey and invite code
  const [phone, setPhone] = useState("");
  // Hardening pass 1 (E41): national numbers are read for this country (region cookie, else Rwanda).
  const [country, setCountry] = useState<RegionCode>("RW");
  useEffect(() => setCountry((c) => savedCountry() ?? c), []);
  const number = readPhone(phone, country);
  const [tried, setTried] = useState(0); // pressed on with a number that can't be right
  const [wait, setWait] = useState(0); // seconds until the code can be sent again
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  const form = useRef<HTMLFormElement>(null);
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "code" | "passkey">("phone");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false); // the code was refused
  const done = () => {
    haptic("success");
    onDone({ invite: invite.trim().toUpperCase() });
  };

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (!number.e164) {
      setTried((n) => n + 1);
      haptic("error");
      form.current?.querySelector<HTMLInputElement>("#phone")?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ devCode?: string }>("/auth/otp/request", { method: "POST", json: { phone: number.e164, country } });
      setDevCode(r.devCode ?? null);
      setCode("");
      setWrong(false);
      setWait(30);
      setStep("code");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(code: string) {
    setBusy(true);
    setError(null);
    try {
      await api("/auth/otp/verify", { method: "POST", json: { phone: number.e164, country, code } });
      await api("/auth/me", { method: "PATCH", json: { locale } }).catch(() => {});
      await reload();
      // E29: offer a passkey once OTP has proven the phone ("Sign in faster next time").
      if (passkeysSupported() && !offerDismissed()) {
        const keys = await api<unknown[]>("/auth/passkeys").catch(() => [1]);
        if (keys.length === 0) {
          setStep("passkey");
          onPasskeyOffer?.();
          return;
        }
      }
      done();
    } catch (err) {
      if ((err as { status?: number }).status === 401) setWrong(true);
      else setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (step === "passkey") return <PasskeyOffer onDone={done} />;

  if (step === "code") {
    return (
      <form onSubmit={(e) => { e.preventDefault(); void verify(code); }} className="flex animate-slide-in flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px] text-mut">{t("auth.sentTo")} <b className="block whitespace-nowrap text-[17px] font-semibold tabular-nums text-fg">{number.e164?.replace(/^(\+\d{3})(\d{3})(\d{3})(\d+)$/, "$1 $2 $3 $4")}</b></p>
          <button type="button" onClick={() => { setStep("phone"); setCode(""); setWrong(false); setError(null); }} className="press min-h-11 shrink-0 rounded-full bg-fill px-4 text-sm font-semibold">{t("auth.changeNumber")}</button>
        </div>
        <CodeField label={t("auth.code")} value={code} bad={wrong} onChange={(v) => { setCode(v); setWrong(false); setError(null); if (v.length === 6 && !busy) void verify(v); }} />
        {wrong && <p role="alert" className="-mt-1 text-[13px] font-medium text-[var(--bad)]">{t("auth.wrong")}</p>}
        {devCode && (
          <p className="text-center text-xs text-mut">
            {t("auth.devCode")}: <button type="button" className="hit font-mono text-gold underline" onClick={() => setCode(devCode)}>{devCode}</button>
          </p>
        )}
        <ErrorNote error={error} />
        <Button className="min-h-[56px]" disabled={busy || code.length !== 6}>{busy ? <Spinner /> : t("auth.verify")}</Button>
        <button type="button" disabled={wait > 0 || busy} onClick={() => void send()} className="min-h-11 self-center rounded-full px-4 text-sm font-semibold tabular-nums text-fg-muted">{wait > 0 ? t("auth.againIn").replace("{n}", String(wait)) : t("auth.again")}</button>
      </form>
    );
  }

  return (
    <form ref={form} noValidate onSubmit={(e) => void send(e)} className="flex flex-col gap-2">
      <div key={tried} className={tried ? "animate-shake" : ""}>
        <PhoneField id="phone" label={t("auth.phone")} value={phone} onChange={(v) => { setPhone(v); setError(null); }} country={country} onCountry={setCountry} show={tried > 0} />
      </div>
      <ErrorNote error={error} />
      <Button className="min-h-[56px]" disabled={busy}>{busy ? <Spinner /> : t("auth.sendCode")}</Button>
      {other ? (
        <div className="flex animate-fade flex-col gap-3">
          <PasskeySignInButton onSignedIn={async () => { await reload(); done(); }} />
          {allowInvite && (
            <label className="block">
              <span className="field-label">{t("pilot.code")}</span>
              <input value={invite} onChange={(e) => setInvite(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" placeholder="NYA-1A2B3C" className="field font-mono tracking-[.15em]" />
            </label>
          )}
        </div>
      ) : (
        <button type="button" onClick={() => setOther(true)} className="inline-flex min-h-11 items-center self-center px-4 text-sm font-semibold text-fg-muted">{t("auth.other")}</button>
      )}
    </form>
  );
}
