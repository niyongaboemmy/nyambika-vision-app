"use client";

import { readPhone, REGION_CODES, REGIONS, type RegionCode } from "@nyambika/contracts/region-data";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Flag } from "@/components/flag";
import { Icon } from "@/components/icons";
import { useSession } from "@/lib/session";

/** Who carries a Rwandan number, by its prefix. */
const network = (e164: string | null) => (/^\+2507[89]/.test(e164 ?? "") ? "MTN" : /^\+2507[23]/.test(e164 ?? "") ? "Airtel" : null);

/**
 * One phone number: flag and dial code, digits that space themselves, a tick when the number can exist, and one short
 * line that says what to fix. A wrong start shows at once; a short number only after they leave or press on.
 */
export function PhoneField({ value, onChange, country, onCountry, label, show = false, autoFocus, id }: {
  value: string; onChange: (v: string) => void; country: RegionCode; /** Without it the country can't be changed. */ onCountry?: (c: RegionCode) => void; label: string; /** They pressed on: show every problem. */ show?: boolean; autoFocus?: boolean; id?: string;
}) {
  const { t } = useSession();
  const own = useId();
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null); // digits before the caret, kept across the spacing
  const [left, setLeft] = useState(false);
  const p = readPhone(value, country);
  const bad = p.problem === "prefix" || p.problem === "long" || ((show || left) && p.problem === "short") || (show && p.problem === "empty");
  const r = REGIONS[country];
  const carrier = network(p.e164);

  useLayoutEffect(() => {
    const el = input.current;
    if (caret.current === null || !el || document.activeElement !== el) return;
    let at = 0;
    for (let n = caret.current; at < el.value.length && n > 0; at++) if (/[\d+]/.test(el.value[at])) n--;
    el.setSelectionRange(at, at);
    caret.current = null;
  });

  const type = (raw: string, at: number) => {
    const next = readPhone(raw, country);
    if (next.country !== country) {
      if (!onCountry) return onChange(raw);
      onCountry(next.country);
      caret.current = next.text.replace(/\s/g, "").length;
    } else caret.current = raw.slice(0, at).replace(/[^\d+]/g, "").length;
    if (next.problem === "long" && next.text.length > value.length && p.problem === null) return; // full: one more digit does nothing
    onChange(next.text);
  };

  return (
    <div>
      <label htmlFor={id ?? own} className="field-label">{label}</label>
      <div className={`field field-box flex! h-[60px]! items-center rounded-full! p-0! ${bad ? "is-bad" : p.e164 ? "is-good" : ""}`}>
        <span className={`relative flex h-full shrink-0 items-center gap-2 pl-5 pr-3 max-[350px]:gap-1.5 max-[350px]:pl-4 max-[350px]:pr-2 ${onCountry ? "rounded-l-full focus-within:bg-fill" : ""}`}>
          <Flag code={country} />
          <span className="text-[17px] font-semibold tabular-nums">+{r.dialCode}</span>
          {onCountry && (
            <>
              <Icon name="chevron" className="size-3.5 rotate-90 text-mut" />
              <select aria-label={t("region.country")} value={country} onChange={(e) => { onCountry(e.target.value as RegionCode); input.current?.focus(); }} className="absolute inset-0 w-full cursor-pointer opacity-0">
                {REGION_CODES.map((c) => <option key={c} value={c}>{REGIONS[c].name} +{REGIONS[c].dialCode}</option>)}
              </select>
            </>
          )}
        </span>
        <span aria-hidden className="h-7 w-px shrink-0 bg-fg/15" />
        <input
          ref={input} id={id ?? own} name="phone" type="tel" inputMode="tel" autoComplete={onCountry ? "tel" : "tel-national"} autoFocus={autoFocus} enterKeyHint="next"
          placeholder={r.phoneExample} value={p.text} aria-invalid={bad || undefined} aria-describedby={`${own}-say`}
          onChange={(e) => type(e.target.value, e.target.selectionStart ?? e.target.value.length)} onFocus={() => setLeft(false)} onBlur={() => setLeft(Boolean(value))}
          className="field-bare h-full min-w-0 flex-1 bg-transparent pl-3 text-[19px] max-[350px]:pl-2 max-[350px]:text-[17px] font-semibold tabular-nums tracking-[0.01em] placeholder:font-normal placeholder:text-mut/70"
        />
        <span className="mr-4 max-[350px]:mr-2.5 flex shrink-0 items-center gap-2">
          {p.e164 && <span className="grid size-6 animate-pop place-items-center rounded-full bg-[#2e7d4f] text-[#fff]"><Icon name="check" className="size-4" /></span>}
        </span>
      </div>
      <p id={`${own}-say`} aria-live="polite" className={`min-h-6 pl-5 pt-1.5 text-[13px] font-medium ${bad ? "text-[var(--bad)]" : "text-mut"}`}>
        {!bad && carrier}
        {bad && (p.problem === "prefix" && country === "RW" ? t("phone.prefix") : p.problem === "short" && p.missing > 0 ? t(p.missing === 1 ? "phone.short1" : "phone.short").replace("{n}", String(p.missing)) : t("phone.like").replace("{x}", r.phoneExample))}
      </p>
    </div>
  );
}

/** The code from the message: six boxes drawn over one real field, so paste and autofill from SMS keep working. */
export function CodeField({ value, onChange, label, bad }: { value: string; onChange: (v: string) => void; label: string; bad: boolean }) {
  const [on, setOn] = useState(false);
  return (
    <div className={`relative ${bad ? "animate-shake" : ""}`}>
      <div aria-hidden className="grid grid-cols-6 gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`grid h-[60px] place-items-center rounded-[18px] bg-[var(--field-bg)] text-[26px] font-bold tabular-nums transition-shadow ${bad ? "shadow-[inset_0_0_0_2px_var(--bad)]" : on && i === Math.min(value.length, 5) ? "shadow-[inset_0_0_0_2px_var(--focus)]" : "shadow-[inset_0_0_0_1px_var(--field-edge)]"}`}>
            {value[i] ? <span key={value[i]} className="animate-pop">{value[i]}</span> : on && i === value.length ? <span className="h-7 w-0.5 animate-pulse bg-fg" /> : null}
          </span>
        ))}
      </div>
      <input id="code" aria-label={label} inputMode="numeric" autoComplete="one-time-code" maxLength={12} autoFocus value={value} aria-invalid={bad || undefined} onFocus={() => setOn(true)} onBlur={() => setOn(false)}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} className="absolute inset-0 size-full cursor-text rounded-[18px] bg-transparent text-center text-transparent caret-transparent outline-none! selection:bg-transparent" />
    </div>
  );
}
