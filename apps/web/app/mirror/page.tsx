"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BodyGuide, GuideStage, TWIN_HEADING, TWIN_LAYOUT, TWIN_STAGE } from "@/components/body-guide";
import { Button, ErrorNote, Screen, Spinner, TopBar } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { CHECK_LABEL, checkPhoto, savePhoto, type Checks } from "@/lib/twin-photo";
import { ConsentCard } from "@/components/consent-card";
import { useSession } from "@/lib/session";
import type { MeasurementsView } from "@/lib/tailor";
import { useLocalImages } from "@/lib/use-local-images";
import { BodyEditor } from "@/components/body-editor";
import { GenderPicker } from "@/components/gender-picker";
import { TWIN_FRAME, TwinStage } from "@/components/twin-stage";
import { DesignTwin } from "./design";
import { PROFILE_LAYOUT, TwinProfile } from "./profile";
import { returnTarget } from "@/lib/nav";
import { Icon } from "@/components/icons";

type Twin = { preview: string; size: string | null; kind: "PHOTO" | "STUDIO" | "VIRTUAL" };
type Step = "intro" | "photo" | "design" | "camera" | "review" | "saving" | "body" | "ready";
/** Mirror moment (US-06.1): a private photo twin, created only after explicit consent. */
export default function Mirror() {
  const { me, loading, t, locale, reload } = useSession();
  const router = useRouter();
  const [step, setStep] = useState<Step>("intro");
  const [consent, setConsent] = useState(false);
  const canStart = consent && Boolean(me?.wears);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [checks, setChecks] = useState<Checks | null>(null);
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [twin, setTwin] = useState<Twin | null>(null);
  // Where the shopper came from (e.g. the Looks stream): we send them straight back once the twin exists.
  const [back, setBack] = useState<string | null>(null);
  const [justMade, setJustMade] = useState(false);
  const opened = useRef(false);
  const keep = useLocalImages(); // signed photo links last five minutes; the page holds its own copy
  const [body, setBody] = useState<MeasurementsView | null>(null);
  const [regender, setRegender] = useState(false);
  useEffect(() => {
    setBack(returnTarget());
    const q = new URLSearchParams(window.location.search);
    if (q.has("design")) setStep("design");
    else if (q.has("photo")) setStep("photo"); // from the try-on tab, which already offered both ways
  }, []);

  useEffect(() => {
    if (loading || me) return;
    const here = back ? `/mirror?next=${encodeURIComponent(back)}` : "/mirror";
    router.replace(`/signin?next=${encodeURIComponent(here)}`);
  }, [loading, me, router, back]);

  useEffect(() => {
    // Once, on arrival: later visits to the intro are a retake and must stay there.
    if (me?.hasTwin && !opened.current) {
      opened.current = true;
      void api<{ twin: Twin | null }>("/twin").then(async (r) => {
        if (r.twin) {
          setTwin({ ...r.twin, preview: await keep(r.twin.preview) });
          const q = new URLSearchParams(window.location.search);
          if (!q.has("retake") && !q.has("design") && !q.has("photo")) setStep("ready");
        }
      });
    }
  }, [me, keep]);
  // Sizes follow the gender, so ask again when it changes.
  useEffect(() => {
    if (me?.hasTwin) void api<MeasurementsView>("/measurements").then(setBody).catch(() => {});
  }, [me?.hasTwin, me?.twinSize, me?.wears]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const outline = useRef<Blob | null>(null);
  async function review(b: Blob) {
    setBlob(b);
    setPreview(URL.createObjectURL(b));
    setStep("review");
    setChecks(null);
    setError(null);
    try {
      const r = await checkPhoto(b);
      outline.current = r.outline;
      setChecks(r.checks);
      setOk(r.ok);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function save() {
    if (!blob) return;
    setStep("saving");
    try {
      await savePhoto({ blob, outline: outline.current }, locale);
      await finish();
    } catch (e) {
      const body = (e as ApiError).body as { checks?: Checks } | undefined;
      if (body?.checks) setChecks(body.checks);
      setError((e as Error).message);
      setStep("review");
    }
  }

  async function persona(n: number) {
    setStep("saving");
    try {
      await api("/twin/persona", { method: "POST", json: { persona: n, consent: true, locale } });
      await finish();
    } catch (e) {
      setError((e as Error).message);
      setStep("intro");
    }
  }

  async function finish() {
    opened.current = true;
    const r = await api<{ twin: Twin }>("/twin");
    setTwin({ ...r.twin, preview: await keep(r.twin.preview) });
    const v = await api<MeasurementsView>("/measurements").catch(() => null);
    setBody(v);
    await reload();
    setJustMade(true);
    // Straight back when they came from a garment; otherwise one last step, their size.
    setStep(v && !v.profile && !back ? "body" : "ready");
  }

  return (
    <Screen>
      <TopBar back="/" title={t("mirror.title")} />
      {(step === "intro" || ((step === "design" || step === "photo") && !me?.wears)) && (
        <main className="mx-auto max-w-[760px] px-4 pb-12 md:px-6 lg:pt-6">
          {!me?.wears || regender ? (
            <div key="you" className="animate-slide-in space-y-5">
              <Steps at={0} />
              <h2 className={HEADING}>{t("mirror.who")}</h2>
              <GenderPicker onDone={() => setRegender(false)} />
              {!me?.wears && <Link href="/" className="press mx-auto flex min-h-11 w-fit items-center rounded-full px-5 text-sm font-semibold text-fg-muted">{t("mirror.later")}</Link>}
            </div>
          ) : (
            <div key="how" className="animate-slide-in space-y-5">
              <Steps at={1} />
              <div className="flex items-center justify-between gap-3">
                <h2 className={HEADING}>{t("mirror.make")}</h2>
                <button type="button" onClick={() => setRegender(true)} className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-fill px-4 text-sm font-semibold"><Icon name="person" className="size-4 text-gold" /> {t(me.wears === "MEN" ? "gender.man" : "gender.woman")} <span className="font-normal text-mut">{t("mirror.change")}</span></button>
              </div>
              <ErrorNote error={error} />
              <div className="grid grid-cols-2 gap-3 md:gap-4">
                <Way title={t("mirror.photo")} line={t("mirror.photoLine")} onClick={() => setStep("photo")}><BodyGuide className="absolute inset-0 m-auto h-[82%]" /><span aria-hidden className="absolute inset-0 -z-10 bg-[#1c1714]" /></Way>
                <Way title={t("mirror.design")} line={t("mirror.designLine")} onClick={() => setStep("design")}><img src={`/people/${me.wears === "MEN" ? "m1" : "w1"}-base.webp`} alt="" className="absolute inset-x-0 bottom-[3%] mx-auto h-[92%] transition-transform duration-700 ease-[var(--ease-spring)] group-hover:scale-[1.04]" /></Way>
              </div>
              {twin && <button type="button" onClick={() => setStep("ready")} className="min-h-11 w-full text-sm font-semibold text-gold">{t("mirror.keep")}</button>}
            </div>
          )}
        </main>
      )}

      {step === "design" && me?.wears && <DesignTwin key={me.wears} onMade={finish} onBack={() => setStep("intro")} />}

      {step === "photo" && me?.wears && (
        <main className={LAYOUT}>
          <GuideStage className={`${STAGE} max-md:h-[36dvh]! max-md:min-h-0!`}>
            <p className="absolute inset-x-0 bottom-4 text-center text-sm font-medium text-[#fff]/85 max-md:hidden">{t("mirror.frame")}</p>
          </GuideStage>
          <div key="photo" className="animate-slide-in space-y-3">
            <Steps at={1} />
            <div className="flex items-end justify-between gap-3 pb-2 pt-2">
              <h2 className={HEADING}>{t("mirror.one")}</h2>
            </div>
            <p className="text-sm text-mut md:hidden">{t("mirror.frame")}</p>
            <ConsentCard consent={consent} setConsent={setConsent} />
            <ErrorNote error={error} />
            <div className="grid gap-2 sm:max-md:grid-cols-2">
              <Button className="w-full" disabled={!canStart} onClick={() => setStep("camera")}><Icon name="camera" className="size-5" /> {t("mirror.camera")}</Button>
              <label className={`glass flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-center font-semibold focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-gold ${!canStart ? "pointer-events-none opacity-50" : "cursor-pointer"}`}>
                <Icon name="image" className="size-5 shrink-0" /> {t("mirror.upload")}
                <input type="file" accept="image/*" className="sr-only" disabled={!canStart} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void review(f); }} />
              </label>
            </div>
            <button type="button" onClick={() => setStep("intro")} className="min-h-11 w-full text-sm font-semibold text-gold">{t("common.back")}</button>
            {process.env.NODE_ENV !== "production" && <details className="text-center text-sm text-mut">
              <summary className="inline-flex min-h-11 cursor-pointer items-center">{t("mirror.useDemo")}</summary>
              <p className="mt-1 text-xs">Synthetic · no real person</p>
              <div className="mt-2 flex justify-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} disabled={!canStart} onClick={() => persona(n)} className="glass size-11 rounded-full font-semibold disabled:opacity-40" aria-label={`Persona ${n}`}>
                    {n}
                  </button>
                ))}
              </div>
            </details>}
          </div>
        </main>
      )}

      {step === "camera" && <Camera onCapture={review} onCancel={() => setStep("photo")} />}

      {(step === "review" || step === "saving") && (
        <main className={PROFILE_LAYOUT}>
          <div className="mx-auto md:mx-0">{preview && <TwinStage now={{ src: preview, alt: "Your capture" }} by="next" before={null} className={TWIN_FRAME}>{((!checks && !error) || step === "saving") && <span aria-hidden className="tw-sheen" />}</TwinStage>}</div>
          <div className="max-w-[520px] space-y-4 max-md:max-w-none">
          <div className="max-md:hidden"><Steps at={1} /></div>
          {!checks && !error && <p className="flex items-center justify-center gap-2 text-mut"><Spinner /> {t("mirror.checking")}</p>}
          {checks && (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm md:text-[15px]">
              {Object.entries(checks).map(([k, c]) => (
                <li key={k} className={`flex items-start gap-2 ${c.pass ? "" : "order-first col-span-2"}`}>
                  <Icon name={c.pass ? "check" : "x"} className={`mt-px size-[18px] shrink-0 ${c.pass ? "text-mint" : "text-terra"}`} />
                  <span className="min-w-0"><span className="font-semibold">{CHECK_LABEL[k] ?? k}<span className="sr-only">{c.pass ? ": passed" : ": failed"}</span></span>{!c.pass && <span className="block text-[13px] text-mut">{c.note}</span>}</span>
                </li>
              ))}
            </ul>
          )}
          <ErrorNote error={error} />
          {me?.hasTwin && <p className="text-center text-sm text-mut">{t("mirror.replaces")}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="glass" onClick={() => setStep("camera")}>{t("mirror.retake")}</Button>
            <Button disabled={!ok || step === "saving"} onClick={save}>{step === "saving" ? <><Spinner /> {t("mirror.creating")}</> : t("mirror.save")}</Button>
          </div>
          </div>
        </main>
      )}

      {step === "body" && twin && body && (
        <main className={PROFILE_LAYOUT}>
          <div className="mx-auto max-md:hidden md:sticky md:top-24 md:mx-0"><TwinStage now={{ src: twin.preview, alt: "Your twin" }} by="next" before={null} className={TWIN_FRAME} /></div>
          <div className="max-w-[520px] animate-slide-in space-y-5 max-md:max-w-none">
            <Steps at={2} />
            <div>
              <p role="status" className="flex items-center gap-1.5 text-sm font-semibold text-mint"><Icon name="checkCircle" className="size-4" /> {t("mirror.ready")}</p>
              <h2 className={`${HEADING} mt-1`}>{t("mirror.size")}</h2>
            </div>
            <BodyEditor view={body} onSaved={(v) => { setBody(v); setStep("ready"); }} onLater={() => setStep("ready")} />
          </div>
        </main>
      )}

      {step === "ready" && twin && <TwinProfile photo={twin.preview} kind={twin.kind} onStudio={async () => { await api("/twin/studio", { method: "POST" }); await finish(); }} body={body} setBody={setBody} back={back} justMade={justMade} onRetake={() => { setJustMade(false); setStep("intro"); }} />}
    </Screen>
  );
}

const [LAYOUT, STAGE, HEADING] = [TWIN_LAYOUT, TWIN_STAGE, TWIN_HEADING];

/** One of the two ways to a twin, as a picture to tap. */
function Way({ title, line, onClick, children }: { title: string; line: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="press group overflow-hidden rounded-[26px] bg-fill text-left shadow-e1 transition-shadow hover:shadow-e2">
      <span className="studio-wall relative isolate block h-[44dvh] max-h-[460px] overflow-hidden text-[#fff]">{children}</span>
      <span className="flex items-center justify-between gap-2 p-4">
        <span className="min-w-0"><span className="block text-[17px] font-bold">{title}</span><span className="block text-sm text-mut">{line}</span></span>
        <Icon name="chevron" className="size-5 shrink-0 text-gold transition-transform group-hover:translate-x-1" />
      </span>
    </button>
  );
}

/** Three short steps: you, photo, size. */
function Steps({ at }: { at: number }) {
  return (
    <ol aria-label={`Step ${at + 1} of 3`} className="flex gap-1.5">
      {[0, 1, 2].map((i) => <li key={i} aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-fg/15"><span className={`block h-full origin-left rounded-full bg-terra transition-transform duration-700 ${i <= at ? "" : "scale-x-0"}`} /></li>)}
    </ol>
  );
}

/** Camera capture with live on-device light check; nothing leaves the phone until the shopper captures. */
function Camera({ onCapture, onCancel }: { onCapture: (b: Blob) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [light, setLight] = useState<"ok" | "dark" | "bright" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let s: MediaStream | null = null;
    let on = true;
    const none = () => on && setError("Camera unavailable · upload a photo instead");
    if (!navigator.mediaDevices?.getUserMedia) return none(), undefined;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user", width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: false })
      .then((m) => {
        if (!on) return m.getTracks().forEach((tr) => tr.stop());
        s = m;
        setStream(m);
        if (video.current) video.current.srcObject = m;
      })
      .catch(none);
    return () => {
      on = false;
      s?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  useEffect(() => {
    if (!stream) return;
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 56;
    const id = setInterval(() => {
      const v = video.current;
      const ctx = c.getContext("2d");
      if (!v || !ctx || v.readyState < 2) return;
      ctx.drawImage(v, 0, 0, c.width, c.height);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const mean = sum / (d.length / 4);
      setLight(mean < 45 ? "dark" : mean > 215 ? "bright" : "ok");
    }, 500);
    return () => clearInterval(id);
  }, [stream]);

  const grab = useCallback(() => {
    const v = video.current;
    if (!v) return;
    // Save what the frame shows: the visible part only (a laptop camera is landscape), and the right way round, so
    // logos and lettering read correctly on every look.
    const shown = Math.min(v.clientWidth / v.clientHeight, 0.75);
    const w = Math.min(v.videoWidth, Math.round(v.videoHeight * shown));
    const h = Math.min(v.videoHeight, Math.round(w / shown));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d")!.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, w, h);
    c.toBlob((b) => b && onCapture(b), "image/jpeg", 0.95);
  }, [onCapture]);

  useEffect(() => {
    if (count === null) return;
    const id = setTimeout(() => {
      if (count > 1) return setCount(count - 1);
      setCount(null);
      grab();
    }, 1000);
    return () => clearTimeout(id);
  }, [count, grab]);

  return (
    <main className="theme-media relative mx-4 h-[calc(100dvh-140px)] overflow-hidden rounded-[32px] bg-black md:mx-auto md:max-w-[600px] lg:h-[calc(100dvh-200px)]">
      <video ref={video} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <BodyGuide className="h-[80%]" />
        <div className="absolute inset-x-0 h-0.5 animate-[scan_2.4s_ease-in-out_infinite] bg-[#fff]/70 shadow-[0_0_18px_2px_rgba(255,255,255,.45)] motion-reduce:hidden" />
      </div>
      {count && <div className="absolute inset-0 grid place-items-center font-display text-8xl font-black">{count}</div>}
      <div className="absolute inset-x-0 top-3 text-center">
        <span className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm">
          <Icon name={error ? "camera" : light === "dark" ? "bulb" : light === "bright" ? "sun" : "person"} className="size-4" />
          {error ? error : light === "dark" ? "Find more light" : light === "bright" ? "Too bright · out of direct sun" : "Stand back · whole body in the outline"}
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-6">
        <Button variant="glass" onClick={onCancel}>Cancel</Button>
        <button aria-label="Capture in 3 seconds" disabled={!stream || count !== null} onClick={() => setCount(3)} className="size-20 rounded-full border-4 border-white bg-white/20 disabled:opacity-40" />
        <span className="w-[88px]" />
      </div>
    </main>
  );
}
