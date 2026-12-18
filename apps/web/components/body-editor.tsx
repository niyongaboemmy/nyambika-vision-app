"use client";

import { bodyFromShirt, bodySize, FITS, MEASUREMENT_LIMITS, type Fit, type SHIRT_ROOM, sizePrefill, type Measurements } from "@nyambika/contracts/tailor-data";
import { useEffect, useState, type ReactNode } from "react";
import { ConsentCard } from "@/components/consent-card";
import { Icon } from "@/components/icons";
import { Button, ErrorNote } from "@/components/ui";
import { api } from "@/lib/api";
import { VirtualPerson, type Tape } from "@/components/virtual-person";
import { LOOKS, PEOPLE, SHAPES, shapeNear, withShape, type BodyCm } from "@/lib/virtual-person";
import { useSession } from "@/lib/session";
import type { MeasurementsView } from "@/lib/tailor";

type Key = "heightCm" | "shoulderCm" | "bustCm" | "waistCm" | "hipsCm" | "inseamCm";
const ROWS = [["heightCm", "size.height"], ["shoulderCm", "tw.shoulders"], ["bustCm", "size.bust"], ["waistCm", "size.waist"], ["hipsCm", "size.hips"], ["inseamCm", "tw.inseam"]] as const satisfies readonly (readonly [Key, string])[];
const RANGE: Record<Key, [number, number]> = { heightCm: [140, 210], shoulderCm: [30, 60], bustCm: [60, 150], waistCm: [55, 150], hipsCm: [65, 160], inseamCm: [60, 100] };
const FIT_KEY = { CLOSE: "fit.close", REGULAR: "fit.regular", LOOSE: "fit.loose" } as const;

/** Centimetres or inches, as the shopper reads a tape; kept on this device. */
export function useUnit(): ["cm" | "in", (u: "cm" | "in") => void] {
  const [unit, setUnit] = useState<"cm" | "in">("cm");
  useEffect(() => { if (localStorage.getItem("nyambika-unit") === "in") setUnit("in"); }, []);
  return [unit, (u) => { localStorage.setItem("nyambika-unit", u); setUnit(u); }];
}
export const shown = (cm: number, unit: "cm" | "in", tall = false) => {
  if (unit === "cm") return `${Math.round(cm)} cm`;
  const inch = cm / 2.54;
  return tall ? `${Math.floor(inch / 12)}′${Math.round(inch % 12)}″` : `${Math.round(inch)}″`;
};

/** A body shape as a drawing: shoulders, chest, waist and hips, the widths the shape gives them. */
export function ShapeIcon({ mix, men }: { mix: { bustCm: number; waistCm: number; hipsCm: number; shoulderCm: number }; men: boolean }) {
  const base = men ? { s: 15, b: 13.5, w: 11.5, h: 12.5 } : { s: 12.5, b: 12.5, w: 9.5, h: 13.5 };
  // Drawn at twice the difference, so a shape reads at a glance.
  const x = (v: number) => 1 + (v - 1) * 2.2;
  const [s, b, w, h] = [base.s * x(mix.shoulderCm), base.b * x(mix.bustCm), base.w * x(mix.waistCm), base.h * x(mix.hipsCm)];
  return (
    <svg viewBox="0 0 64 60" className="h-14 w-auto" aria-hidden>
      <circle cx="32" cy="4.5" r="4" fill="currentColor" opacity=".9" />
      <path d={shapePath(s, b, w, h)} fill="currentColor" opacity=".9" />
    </svg>
  );
}
const shapePath = (s: number, b: number, w: number, h: number) =>
  `M27 9 Q${32 - s} 10 ${32 - s} 15 L${32 - b} 24 Q${32 - w} 31 ${32 - w} 34 Q${32 - w} 38 ${32 - h} 44 L${32 - h + 1} 58 L32 58 L${32 + h - 1} 58 L${32 + h} 44 Q${32 + w} 38 ${32 + w} 34 Q${32 + w} 31 ${32 + b} 24 L${32 + s} 15 Q${32 + s} 10 37 9 Z`;

/** A tee on a body: the gap between them is the fit. */
export function FitShape({ ease }: { ease: number }) {
  const [l, r] = [22 - ease, 42 + ease];
  return (
    <svg viewBox="0 0 64 64" className="h-14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d="M24 14c-1 14 0 26-1 46M40 14c1 14 0 26 1 46" strokeOpacity=".35" />
      <path d={`M25 8 ${l - 5} 14l-4 12 7 3 ${2 + ease * 0.1}-3V${50 + ease * 0.5}H${r}V26l${2 + ease * 0.1} 3 7-3-4-12L39 8c-2 4-12 4-14 0Z`} />
    </svg>
  );
}

/** Close, regular or loose: three tees on a body. */
export function FitPicker({ value, onChange }: { value: Fit; onChange: (f: Fit) => void }) {
  const { t } = useSession();
  return (
    <div role="radiogroup" aria-label={t("fit.title")} className="grid grid-cols-3 gap-2.5">
      {FITS.map((f, i) => (
        <button key={f} type="button" role="radio" aria-checked={f === value} onClick={() => { navigator.vibrate?.(8); onChange(f); }} className={`press grid justify-items-center gap-2 rounded-[22px] px-2 pb-3.5 pt-4 text-[15px] font-semibold transition-colors duration-300 ${f === value ? "bg-fg text-surface" : "bg-fill hover:bg-surface-3"}`}>
          <FitShape ease={[0, 5, 11][i]} />
          {t(FIT_KEY[f])}
        </button>
      ))}
    </div>
  );
}

/** Who stands in: fictional people per gender, chosen by face. */
export function FacePicker({ gender, value, onChange }: { gender: string; value: string; onChange: (who: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Skin tone" className="flex flex-wrap gap-3">
      {PEOPLE[gender === "MEN" ? "MEN" : "WOMEN"].map((p, i) => (
        <button key={p} type="button" role="radio" aria-checked={p === value} aria-label={LOOKS[i]} onClick={() => onChange(p)} title={LOOKS[i]} className={`press size-14 overflow-hidden rounded-full bg-fill ring-offset-2 sm:size-16 ring-offset-surface transition-shadow ${p === value ? "ring-[3px] ring-terra" : "ring-1 ring-line"}`}>
          <img src={`/people/${p}-face.webp`} alt="" className="size-full object-cover" />
        </button>
      ))}
    </div>
  );
}

const SEEN = "nyambika-person";
/** The virtual person last chosen on this device, for this gender. */
export function usePerson(gender: string): [string, (who: string) => void] {
  const mine: readonly string[] = PEOPLE[gender === "MEN" ? "MEN" : "WOMEN"];
  const [who, setWho] = useState<string>(mine[0]);
  useEffect(() => {
    const last = localStorage.getItem(SEEN);
    if (last) setWho(last);
  }, []);
  return [mine.includes(who) ? who : mine[0], (w) => { localStorage.setItem(SEEN, w); setWho(w); }];
}

type Sits = keyof typeof SHIRT_ROOM;

/** Measure clothes instead of the body: a shirt that already fits, laid flat, armpit to armpit. */
function ShirtTape({ gender, unit, onChange }: { gender: string | null; unit: "cm" | "in"; onChange: (b: ReturnType<typeof bodyFromShirt>) => void }) {
  const { t } = useSession();
  const [cm, setCm] = useState(gender === "MEN" ? 54 : 50);
  const [sits, setSits] = useState<Sits>("REGULAR");
  const use = (w: number, s: Sits) => { setCm(w); setSits(s); onChange(bodyFromShirt(w, s, gender)); };
  return (
    <div className="space-y-3">
      <div className="studio-wall relative overflow-hidden rounded-[22px] px-8 pb-4 pt-5">
        <div className="relative mx-auto w-full max-w-[240px]">
          <img src="/size/tee.webp" alt={t("size.shirtHow")} className="w-full transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `scaleX(${0.86 + (cm - 36) / 130})` }} />
          <span aria-hidden className="absolute left-[20.5%] right-[23.5%] top-[39%] transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `scaleX(${0.86 + (cm - 36) / 130})` }}>
            <span className="block h-[3px] rounded-full bg-[#1c1714]" /><span className="absolute -left-1 -top-[7px] h-[17px] w-[3px] rounded-full bg-[#1c1714]" /><span className="absolute -right-1 -top-[7px] h-[17px] w-[3px] rounded-full bg-[#1c1714]" />
          </span>
          <span className="absolute left-[48.5%] top-[46%] -translate-x-1/2 rounded-full bg-[#1c1714] px-3 py-1 text-[15px] font-bold tabular-nums text-[#fff]">{shown(cm, unit)}</span>
        </div>
        <p className="mt-3 text-center text-[13px] font-medium text-[#1c1714]">{t("size.shirtHow")}</p>
      </div>
      <input type="range" min={36} max={76} value={cm} aria-label={t("size.shirtHow")} aria-valuetext={shown(cm, unit)} onChange={(e) => use(Number(e.target.value), sits)} className="slide w-full" style={{ "--at": `${((cm - 36) / 40) * 100}%` } as React.CSSProperties} />
      <div role="radiogroup" aria-label={t("size.sits")} className="grid grid-cols-3 gap-2">
        {(["CLOSE", "REGULAR", "LOOSE"] as const).map((s) => <button key={s} type="button" role="radio" aria-checked={s === sits} onClick={() => use(cm, s)} className={`press min-h-11 rounded-full text-sm font-semibold ${s === sits ? "bg-fg text-surface" : "bg-fill"}`}>{t(`size.${s.toLowerCase()}` as "size.close")}</button>)}
      </div>
    </div>
  );
}

/** Six tapes to slide, or a shirt that fits; in centimetres or inches. */
export function BodyControls({ m, set, onActive }: { m: BodyCm; set: (m: BodyCm) => void; onActive: (k: Key | null) => void }) {
  const { me, t } = useSession();
  const [shirt, setShirt] = useState(false);
  const [unit, setUnit] = useUnit();
  const usual = sizePrefill(me?.wears)[bodySize(m, me?.wears) ?? "M"] as Required<Measurements>;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div role="tablist" aria-label="How to find your size" className="grid min-w-0 flex-1 grid-cols-2 rounded-full bg-fill p-1">
          {[false, true].map((on) => (
            <button key={String(on)} type="button" role="tab" aria-selected={shirt === on} onClick={() => setShirt(on)} className={`press inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-semibold transition-colors ${shirt === on ? "bg-surface-2 shadow-e1" : "text-fg-muted"}`}>
              <Icon name={on ? "hanger" : "ruler"} className="size-[18px] shrink-0" /> <span className="truncate">{t(on ? "size.shirt" : "size.body")}</span>
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label="Units" className="grid shrink-0 grid-cols-2 rounded-full bg-fill p-1">
          {(["cm", "in"] as const).map((u) => <button key={u} type="button" role="radio" aria-checked={unit === u} onClick={() => setUnit(u)} className={`press min-h-10 min-w-10 rounded-full px-2 text-sm font-semibold ${unit === u ? "bg-surface-2 shadow-e1" : "text-fg-muted"}`}>{u}</button>)}
        </div>
      </div>
      {shirt && <ShirtTape gender={me?.wears ?? null} unit={unit} onChange={(b) => set({ ...m, ...b })} />}
      <div className="space-y-0.5">
        {(shirt ? ROWS.slice(0, 1) : ROWS).map(([k, name]) => {
          const label = t(name);
          const [min, max] = [Math.max(RANGE[k][0], MEASUREMENT_LIMITS[k][0]), RANGE[k][1]];
          const v = Math.round(m[k] ?? usual[k]);
          return (
            <label key={k} className="grid grid-cols-[minmax(72px,auto)_minmax(0,1fr)_64px] items-center gap-3 text-[15px]">
              <span className={`font-medium ${m[k] === undefined ? "text-mut" : ""}`}>{label}</span>
              <input type="range" min={min} max={max} value={v} aria-label={label} aria-valuetext={shown(v, unit, k === "heightCm")} onFocus={() => onActive(k)} onBlur={() => onActive(null)} onPointerDown={() => onActive(k)} onPointerUp={() => onActive(null)} onChange={(e) => set({ ...m, [k]: Number(e.target.value) })} className="slide h-11 w-full" style={{ ["--at" as string]: `${((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100}%` }} />
              <span className={`text-right font-semibold tabular-nums ${m[k] === undefined ? "text-mut" : ""}`}>{shown(v, unit, k === "heightCm")}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

/** Body shapes as drawings, then the everyday size: two taps to a body close to theirs. */
export function ShapeControls({ m, set, gender }: { m: BodyCm; set: (m: BodyCm) => void; gender: string }) {
  const { t } = useSession();
  const men = gender === "MEN";
  const near = shapeNear(m, gender);
  const sizes = sizePrefill(gender);
  const size = bodySize(m, gender);
  const shapes = SHAPES[men ? "MEN" : "WOMEN"] as Record<string, { bustCm: number; waistCm: number; hipsCm: number; shoulderCm: number }>;
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label={t("tw.shape")} className="no-scrollbar -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-5 sm:px-0">
        {Object.entries(shapes).map(([k, mix]) => (
          <button key={k} type="button" role="radio" aria-checked={k === near} onClick={() => { navigator.vibrate?.(8); set(withShape(m, k, gender)); }} className={`press grid w-[84px] shrink-0 snap-start justify-items-center gap-1.5 rounded-[20px] px-1 pb-2.5 pt-3 text-[13px] font-semibold transition-colors duration-300 sm:w-auto ${k === near ? "bg-fg text-surface" : "bg-fill text-fg hover:bg-surface-3"}`}>
            <ShapeIcon mix={mix} men={men} />
            <span className="max-w-full truncate">{t(`shape.${k}` as "shape.pear")}</span>
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Size" className="grid grid-cols-6 gap-1.5">
        {Object.keys(sizes).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={s === size} onClick={() => set(withShape({ ...m, ...(sizes[s] as BodyCm), heightCm: m.heightCm, inseamCm: m.inseamCm }, near, gender))} className={`press min-h-11 rounded-full text-[15px] font-semibold transition-colors ${s === size ? "bg-fg text-surface" : "bg-fill hover:bg-surface-3"}`}>{s}</button>
        ))}
      </div>
    </div>
  );
}

type Tab = "you" | "shape" | "tape" | "fit";
/** The twin's tools, one at a time behind four tabs; graphics first. */
export function ShaperPanel({ m, set, gender, who, setWho, fit, setFit, onActive, start = "shape" }: {
  m: BodyCm; set: (m: BodyCm) => void; gender: string; who: string; setWho: (w: string) => void;
  fit?: Fit; setFit?: (f: Fit) => void; onActive: (k: Key | null) => void; start?: Tab;
}) {
  const { t } = useSession();
  const [tab, setTab] = useState<Tab>(start);
  const tabs: [Tab, string, Parameters<typeof Icon>[0]["name"]][] = [["you", t("tw.you"), "user"], ["shape", t("tw.shape"), "person"], ["tape", t("tw.tape"), "ruler"], ...(setFit ? [["fit", t("fit.title"), "hanger"] as [Tab, string, "hanger"]] : [])];
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="MyTwin" className={`grid gap-1 rounded-full bg-fill p-1 ${tabs.length === 4 ? "grid-cols-4" : "grid-cols-3"}`}>
        {tabs.map(([k, label, icon]) => (
          <button key={k} type="button" role="tab" id={`tw-${k}`} aria-selected={tab === k} aria-controls="tw-panel" onClick={() => setTab(k)} className={`press inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-full px-1 text-sm font-semibold transition-colors ${tab === k ? "bg-surface-2 shadow-e1" : "text-fg-muted hover:text-fg"}`}>
            <Icon name={icon} className="size-[17px] shrink-0 max-[359px]:hidden" /><span className="truncate">{label}</span>
          </button>
        ))}
      </div>
      <div id="tw-panel" role="tabpanel" aria-labelledby={`tw-${tab}`} key={tab} className="animate-rise">
        {tab === "you" && <FacePicker gender={gender} value={who} onChange={setWho} />}
        {tab === "shape" && <ShapeControls m={m} set={set} gender={gender} />}
        {tab === "tape" && <BodyControls m={m} set={set} onActive={onActive} />}
        {tab === "fit" && fit && setFit && <FitPicker value={fit} onChange={setFit} />}
      </div>
    </div>
  );
}

/** The person to shape, with the size they are now: pull the body, or use the panel. */
export function ShaperStage({ m, set, who, gender, active, onActive, className, children }: {
  m: BodyCm; set: (m: BodyCm) => void; who: string; gender: string; active: Key | null; onActive: (k: Key | null) => void; className: string; children?: ReactNode;
}) {
  const { t } = useSession();
  const size = bodySize(m, gender);
  const labels = { heightCm: t("size.height"), bustCm: t("size.bust"), waistCm: t("size.waist"), hipsCm: t("size.hips") };
  const tape = active && active in labels ? (active as Tape | "heightCm") : null;
  return (
    <div className="relative">
      <VirtualPerson who={who} m={m} gender={gender} tape={tape} onShape={(n, k) => { set(n); onActive(k); }} labels={labels} hint={t("tw.drag")} className={className} />
      <p key={size} aria-live="polite" className="pointer-events-none absolute left-5 top-4 animate-pop font-display text-[52px] font-bold leading-none tracking-[-0.04em] text-[#1c1714] lg:text-[76px]">{size}</p>
      {children}
    </div>
  );
}

/** Shape, size and fit, edited on the person. Saved encrypted. */
export function BodyEditor({ view, onSaved, onLater }: { view: MeasurementsView; onSaved: (v: MeasurementsView) => void; onLater?: () => void }) {
  const { me, t } = useSession();
  const gender = me?.wears ?? "WOMEN";
  const [who, setWho] = usePerson(gender);
  const [draft, setDraft] = useState(() => ({ ...sizePrefill(gender).M, ...view.prefill, ...view.profile, ...(view.profile ? {} : { shoulderCm: undefined, inseamCm: undefined }) }) as BodyCm);
  const [touched, setTouched] = useState(false);
  const [active, setActive] = useState<Key | null>(null);
  const [consent, setConsent] = useState(Boolean(view.profile));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      // Only what is shown here, over what they had: a size's typical neck or sleeve is not their measurement.
      const mine = { ...view.profile, ...Object.fromEntries(ROWS.map(([k]) => [k, draft[k]]).filter(([, v]) => v !== undefined)) };
      onSaved(await api<MeasurementsView>("/measurements", { method: "PUT", json: { measurements: mine, consent: true, source: touched || view.profile ? "MANUAL" : "TWIN_ESTIMATE" } }));
      navigator.vibrate?.(10);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const set = (m: BodyCm) => { setTouched(true); setDraft(m); };
  return (
    <div className="space-y-5">
      <ShaperStage m={draft} set={set} who={who} gender={gender} active={active} onActive={setActive} className="h-[min(48dvh,440px)] rounded-[22px]">
        <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-[#1c1714]/75 px-2.5 py-1 text-xs font-medium text-[#fff]">{t("size.model")}</span>
      </ShaperStage>
      <ShaperPanel m={draft} set={set} gender={gender} who={who} setWho={setWho} onActive={setActive} />
      {!view.profile && <ConsentCard consent={consent} setConsent={setConsent} title="Keep encrypted, for size advice" about="Your measurements are stored encrypted and used to recommend sizes. You can delete them any time." label="Store my measurements encrypted to recommend sizes" />}
      <ErrorNote error={error} />
      <div className={onLater ? "grid grid-cols-2 gap-2" : ""}>
        {onLater && <Button variant="glass" onClick={onLater}>{t("size.later")}</Button>}
        <Button className="w-full" disabled={busy || !consent} onClick={save}>{busy ? "Saving…" : "Save my size"}</Button>
      </div>
    </div>
  );
}
