"use client";

import type { Locale } from "@nyambika/i18n";
import { DetourLink } from "@/components/detour-link";
import { Button, Chip, Sheet } from "@/components/ui";
import { useSession } from "@/lib/session";
import { canSpeak, defaultVoice, speak, useVoices, voiceLabel, type VoicePrefs } from "@/lib/voice";
import { Icon } from "@/components/icons";

/** Voice consent and spoken-reply settings: opened on demand, so split from voice-muse.tsx (JS budget). */

export function VoiceConsentSheet({ open, onAllow, onType, onClose }: { open: boolean; onAllow: () => void; onType: () => void; onClose: () => void }) {
  const { t } = useSession();
  return (
    <Sheet open={open} onClose={onClose}>
      <p className="font-display text-xl font-black"><Icon name="mic" className="mr-1.5 inline size-5 align-[-3px]" />{t("voice.consentTitle")}</p>
      <p className="mt-2 text-sm text-txt/90">{t("voice.consentBody")}</p>
      <ul className="mt-3 space-y-1 text-sm text-mut">
        <li>• {t("voice.notStored")}</li>
        <li>• {t("voice.editFirst")}</li>
      </ul>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button variant="glass" onClick={onType}><Icon name="keyboard" className="size-5" /> {t("voice.typeInstead")}</Button>
        <Button onClick={onAllow}>{t("voice.allow")}</Button>
      </div>
      <DetourLink href="/trust" className="mt-3 flex min-h-11 items-center justify-center text-xs text-mut underline">{t("trust.title")}</DetourLink>
    </Sheet>
  );
}

const LANG_NAME: Record<Locale, string> = { rw: "Kinyarwanda", en: "English", fr: "Français", sw: "Kiswahili" };

export function VoiceSettingsSheet({ open, onClose, prefs, setPrefs }: { open: boolean; onClose: () => void; prefs: VoicePrefs; setPrefs: (p: VoicePrefs) => void }) {
  const { t, locale } = useSession();
  const voices = useVoices(locale);
  const current = prefs.voice[locale];
  return (
    <Sheet open={open} onClose={onClose}>
      <p className="font-display text-xl font-black"><Icon name="volume" className="mr-1.5 inline size-5 align-[-3px]" />{t("voice.replies")}</p>
      <label className="mt-3 flex items-center gap-3">
        <span className="flex-1">
          <span className="block text-sm font-semibold">{t("voice.speakReplies")}</span>
          <span className="block text-xs text-mut">{t("voice.speakRepliesBody")}</span>
        </span>
        <input type="checkbox" role="switch" className="peer sr-only" checked={!prefs.muted} onChange={(e) => setPrefs({ ...prefs, muted: !e.target.checked })} />
        <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition peer-focus-visible:outline-2 peer-focus-visible:outline-gold ${!prefs.muted ? "bg-mint" : "bg-white/20"}`}>
          <span className={`absolute top-0.5 size-6 rounded-full bg-[#fff] transition-all ${!prefs.muted ? "left-[22px]" : "left-0.5"}`} />
        </span>
      </label>
      <fieldset className="mt-4">
        <legend className="mb-2 text-xs font-semibold uppercase tracking-widest text-mut">{t("voice.voiceFor")} {LANG_NAME[locale]}</legend>
        {!canSpeak() || voices.length === 0 ? (
          <p className="text-sm text-mut">{t("voice.noVoice")}</p>
        ) : (
          <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto">
            {voices.map((v) => (
              <Chip key={v.voiceURI} active={(voices.find((x) => x.voiceURI === current) ?? defaultVoice(voices)) === v} onClick={() => setPrefs({ ...prefs, voice: { ...prefs.voice, [locale]: v.voiceURI } })}>
                {voiceLabel(v)}
              </Chip>
            ))}
          </div>
        )}
      </fieldset>
      <Button variant="glass" className="mt-4 w-full" disabled={prefs.muted || voices.length === 0} onClick={() => speak(t("voice.sample"), locale, prefs)}><Icon name="play" className="size-5" filled /> {t("voice.play")}</Button>
    </Sheet>
  );
}
