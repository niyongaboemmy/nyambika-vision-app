"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { useSession } from "@/lib/session";
import type { SttResult } from "@/lib/voice";
import { Icon } from "@/components/icons";

/** Voice Muse GA (E22) pieces: living orb, consent, transcript review and spoken-reply settings. */

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = (e: MediaQueryListEvent) => setReduced(e.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

/**
 * The orb. While listening, 28 radial bars follow the microphone level and the core swells with
 * the voice. Reduced motion: no spin or swell, a flat level meter carries the same information.
 */
export function VoiceOrb({ phase, levels, speaking }: { phase: string; levels: number[]; speaking: boolean }) {
  const reduced = useReducedMotion();
  const listening = phase === "listening";
  const busy = phase === "thinking" || phase === "transcribing" || phase === "snapping";
  const level = listening ? levels.slice(-4).reduce((a, b) => a + b, 0) / 4 : 0;
  return (
    <div className="relative my-6 grid size-56 place-items-center" aria-hidden>
      {listening && !reduced && (
        <svg viewBox="0 0 224 224" className="absolute inset-0 size-full">
          <defs>
            <linearGradient id="vbar" x1="0" x2="0" y1="1" y2="0">
              <stop offset="0" stopColor="#8b5cf6" />
              <stop offset="1" stopColor="#f2b84b" />
            </linearGradient>
          </defs>
          {levels.map((l, i) => {
            const a = (i / levels.length) * Math.PI * 2;
            const inner = 86;
            const len = 6 + l * 22;
            return (
              <line
                key={i}
                x1={112 + Math.sin(a) * inner}
                y1={112 - Math.cos(a) * inner}
                x2={112 + Math.sin(a) * (inner + len)}
                y2={112 - Math.cos(a) * (inner + len)}
                stroke="url(#vbar)"
                strokeWidth="4"
                strokeLinecap="round"
                opacity={0.45 + l * 0.55}
              />
            );
          })}
        </svg>
      )}
      {speaking && !reduced && <span className="absolute inset-3 animate-pulse-ring rounded-full border-2 border-mint/50" />}
      {/* Idle glow as a radial gradient (a box-shadow on an animated layer rasterises with square edges). */}
      <span className="absolute -inset-2 rounded-full bg-[radial-gradient(closest-side,rgba(192,86,43,.42),rgba(192,86,43,.12)_70%,transparent)]" />
      <span
        className="absolute inset-8 rounded-full"
        style={listening && !reduced ? { transform: `scale(${1 + level * 0.16})`, transition: "transform 90ms cubic-bezier(.2,.8,.2,1)", boxShadow: `0 0 ${60 + level * 90}px rgba(242,184,75,${0.35 + level * 0.4})` } : undefined}
      >
        <span className={`orb absolute inset-0 rounded-full ${reduced ? "" : busy || listening ? "animate-orb" : "animate-[orb-spin_24s_linear_infinite]"}`} />
      </span>
      <span className="absolute inset-[76px] rounded-full bg-[conic-gradient(from_90deg,#fff8,#8b5cf6aa,#38bdf8aa,#f2b84baa,#fff8)] blur-[2px]" />
      {listening && reduced && (
        <span className="absolute -bottom-2 left-1/2 flex h-3 w-40 -translate-x-1/2 overflow-hidden rounded-full bg-white/15">
          <span className="h-full bg-gradient-to-r from-terra to-gold" style={{ width: `${Math.round(level * 100)}%` }} />
        </span>
      )}
    </div>
  );
}

export function RecordingTimer({ elapsed }: { elapsed: number }) {
  const s = Math.floor(elapsed / 1000);
  return (
    <p className="mt-1 font-mono text-xs text-mut" role="timer" aria-live="off">
      ● {s}s / 30s
    </p>
  );
}


/** Editable transcript before it goes to the Muse (FR-AST-04: speak, then confirm). */
export function TranscriptReview({ stt, value, onChange, onSend, onRetry }: { stt: SttResult | null; value: string; onChange: (v: string) => void; onSend: () => void; onRetry: () => void }) {
  const { t } = useSession();
  const pct = stt ? Math.round(stt.confidence * 100) : null;
  return (
    <form className="mt-2 w-full animate-rise" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
      <div className="mb-2 flex flex-wrap items-center justify-center gap-2 text-xs">
        <span className="font-semibold uppercase tracking-[.2em] text-gold">{t("voice.heard")}</span>
        {pct !== null && <span className={`rounded-full px-2 py-0.5 font-semibold ${pct >= 75 ? "bg-mint/20 text-mint" : "bg-gold/20 text-gold"}`}>{pct}% {t("voice.sure")}</span>}
        {stt?.simulated && <span className="rounded-full bg-white/10 px-2 py-0.5 text-mut" title="Development speech adapter: words are scripted, not recognised">dev transcript</span>}
      </div>
      <label htmlFor="transcript" className="sr-only">{t("voice.editLabel")}</label>
      <textarea
        id="transcript"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        maxLength={500}
        className="field resize-none text-center text-lg font-semibold leading-snug"
      />
      <p className="mt-1 text-xs text-mut">{t("voice.editHint")}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button type="button" variant="glass" onClick={onRetry}><Icon name="mic" className="size-5" /> {t("voice.again")}</Button>
        <Button disabled={!value.trim()}><Icon name="send" className="size-5" /> {t("voice.send")}</Button>
      </div>
    </form>
  );
}
