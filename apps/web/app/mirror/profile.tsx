"use client";

import { FITS, type Fit } from "@nyambika/contracts/tailor-data";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BodyEditor, FitShape } from "@/components/body-editor";
import { DetourLink } from "@/components/detour-link";
import { GenderPicker } from "@/components/gender-picker";
import { Icon } from "@/components/icons";
import { toast } from "@/components/kit";
import { ReturnButton } from "@/components/return-button";
import { TWIN_FRAME, TwinStage } from "@/components/twin-stage";
import { Sheet } from "@/components/ui";
import { api } from "@/lib/api";
import { withReturn } from "@/lib/nav";
import type { TriedLook } from "@/lib/looks";
import { useSession } from "@/lib/session";
import type { MeasurementsView } from "@/lib/tailor";

export const PROFILE_LAYOUT = "grid gap-6 px-4 pb-12 md:grid-cols-[auto_minmax(0,1fr)] md:items-start md:gap-8 md:px-6 lg:gap-14 lg:px-0";

const FIT_KEY = { CLOSE: "fit.close", REGULAR: "fit.regular", LOOSE: "fit.loose" } as const;

/** MyTwin as a personal profile: the photo, who they are, their size and how they like clothes to sit. */
export function TwinProfile({ photo, kind, onStudio, body, setBody, back, justMade, onRetake }: {
  photo: string;
  kind: "PHOTO" | "STUDIO" | "VIRTUAL";
  /** Makes the studio twin from a photo kept from before. */
  onStudio: () => Promise<void>;
  /** null while loading */
  body: MeasurementsView | null;
  setBody: (v: MeasurementsView) => void;
  back: string | null;
  justMade: boolean;
  onRetake: () => void;
}) {
  const { me, t, reload } = useSession();
  const [open, setOpen] = useState<"gender" | "body" | "fit" | null>(null);
  const [fit, setFit] = useState<Fit | null>(null); // while it is being saved
  const [making, setMaking] = useState(false);
  const create = async () => {
    setMaking(true);
    await onStudio().catch((e: Error) => toast(e.message));
    setMaking(false);
  };
  const size = body?.size ?? me?.twinSize ?? null;
  const height = body?.profile?.heightCm;

  const chooseFit = async (f: Fit) => {
    setFit(f);
    navigator.vibrate?.(8);
    try {
      await api("/auth/me", { method: "PATCH", json: { fit: f } });
      await reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setFit(null);
    }
  };
  const at = FITS.indexOf(fit ?? me?.fit ?? "REGULAR");

  return (
    <main className={PROFILE_LAYOUT}>
      <div className="relative mx-auto md:sticky md:top-24 md:mx-0">
        <TwinStage now={{ src: photo, alt: kind === "PHOTO" ? "Your photo" : "Your twin" }} by="reveal" before={null} className={TWIN_FRAME}>
          {making && <span role="status" aria-label="Creating your twin" className="tw-sheen" />}
          {kind === "VIRTUAL" && <span className="absolute left-3 top-3 z-10 rounded-full bg-[#1c1714]/75 px-3 py-1.5 text-xs font-semibold text-[#fff]">Virtual twin</span>}
          <div className="absolute inset-x-3 bottom-3 z-10 flex items-end justify-between gap-2">
            <button type="button" aria-label={`${t("body.title")}${size ? `: ${size}` : ""}, on the picture`} onClick={() => setOpen("body")} className="press flex min-h-12 items-center gap-3 rounded-full bg-[#1c1714]/75 p-1.5 text-[15px] md:pr-5 font-semibold text-[#fff]">
              <span className="grid h-9 min-w-9 place-items-center rounded-full bg-[#fff] px-2 font-display font-bold text-[#1c1714]">{size ?? <Icon name="ruler" className="size-4" />}</span>
              <span className="tabular-nums max-md:hidden">{height ? `${height} cm` : t("body.title")}</span>
            </button>
            <button type="button" onClick={onRetake} aria-label={kind === "VIRTUAL" ? "Change my twin" : "Retake photo"} title={kind === "VIRTUAL" ? "Change my twin" : "Retake photo"} className="press grid size-12 place-items-center rounded-full bg-[#1c1714]/75 text-[#fff]"><Icon name="camera" className="size-5" /></button>
          </div>
        </TwinStage>
      </div>

      <div className="tw-stagger min-w-0 max-w-[540px] space-y-8 max-md:max-w-none md:pt-4 lg:space-y-10">
        <div>
          <Name />
          <p className="mt-1 flex items-center gap-1.5 text-sm text-mut"><Icon name="lock" className="size-4" /> Only you see this</p>
        </div>

        <div className="flex divide-x divide-line">
          <Stat label={t("gender.title")} value={me?.wears ? t(me.wears === "MEN" ? "gender.man" : "gender.woman") : "Add"} todo={!me?.wears} onClick={() => setOpen("gender")} />
          <Stat label={t("body.title")} value={body ? (size ?? "Add") : "…"} todo={Boolean(body && !body.profile)} onClick={() => setOpen("body")} />
          <Stat label={t("fit.title")} value={t(FIT_KEY[me?.fit ?? "REGULAR"])} onClick={() => setOpen("fit")} />
        </div>

        {back ? (
          <ReturnButton to={back} auto={justMade} />
        ) : kind === "PHOTO" ? (
          <div className="space-y-2">
            <button type="button" disabled={making} onClick={() => void create()} className="try-cta relative grid min-h-[62px] w-full"><span className="try-cta-face text-[17px]"><Icon name="sparkle" className="try-cta-spark size-[22px]" /> {making ? "Creating your twin…" : "Create my twin"}</span></button>
            <Link href="/mirror/3d" className="press grid min-h-11 place-items-center text-[15px] font-semibold text-mut hover:text-txt">{t("twin3d.tryIn3d")}</Link>
          </div>
        ) : (
          <Link href="/mirror/3d" className="try-cta relative grid min-h-[62px]"><span className="try-cta-face text-[17px]"><Icon name="hanger" className="try-cta-spark size-[22px]" /> {t("twin3d.tryIn3d")}</span></Link>
        )}

        <Latest key={photo} />

        <nav aria-label="MyTwin" className="flex flex-wrap gap-x-6 text-sm font-medium text-mut">
          <DetourLink href="/measurements" className="inline-flex min-h-11 items-center hover:text-txt">All measurements</DetourLink>
          <Link href={withReturn("/trust", back ? withReturn("/mirror", back) : "/mirror")} className="inline-flex min-h-11 items-center hover:text-txt">Privacy and delete</Link>
        </nav>
      </div>

      <Sheet open={open === "gender"} onClose={() => setOpen(null)} title={t("gender.title")}>
        <GenderPicker onDone={() => setOpen(null)} />
        <p className="pb-2 pt-4 text-center text-sm text-mut">You try on pieces cut for you, and unisex ones.</p>
      </Sheet>
      <Sheet open={open === "fit"} onClose={() => setOpen(null)} title={t("fit.title")}>
        <div role="radiogroup" aria-label={t("fit.title")} className="grid grid-cols-3 gap-2.5 pb-2">
          {FITS.map((f, i) => (
            <button key={f} type="button" role="radio" aria-checked={i === at} onClick={() => void chooseFit(f).then(() => setOpen(null))} className={`press grid justify-items-center gap-3 rounded-[22px] px-2 pb-4 pt-6 text-[15px] font-semibold transition-colors duration-300 ${i === at ? "bg-fg text-surface" : "bg-fill hover:bg-surface-3"}`}>
              <FitShape ease={[0, 5, 11][i]} />
              {t(FIT_KEY[f])}
            </button>
          ))}
        </div>
      </Sheet>
      <Sheet open={open === "body" && Boolean(body)} onClose={() => setOpen(null)} title={t("body.title")}>
        {body && <BodyEditor key={me?.wears} view={body} onSaved={(v) => { setBody(v); setOpen(null); }} />}
      </Sheet>
    </main>
  );
}

/** The name is the page's title, and edits in place. */
function Name() {
  const { me, reload, t } = useSession();
  const [name, setName] = useState(me?.name ?? "");
  useEffect(() => setName(me?.name ?? ""), [me?.name]);
  const save = async () => {
    const n = name.trim();
    if (!n || n === me?.name) return setName(me?.name ?? "");
    await api("/auth/me", { method: "PATCH", json: { name: n } }).then(reload, (e: Error) => toast(e.message));
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}>
      <input id="twin-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => void save()} maxLength={60} aria-label="Your name" placeholder={t("mirror.title")} autoComplete="given-name" enterKeyHint="done" className="field-bare w-full truncate bg-transparent font-display text-[30px] font-bold leading-tight tracking-[-0.02em] placeholder:text-txt lg:text-[40px]" />
    </form>
  );
}

/** One fact about the shopper, as plain type. Tap to change it; a dot marks one still to confirm. */
function Stat({ label, value, todo = false, onClick }: { label: string; value: string; todo?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`${label}: ${value}`} className="press group min-w-0 flex-1 px-4 py-1 text-left first:pl-0 last:pr-0 sm:px-6">
      <span key={value} className="block animate-rise truncate font-display text-[26px] font-bold leading-tight tracking-[-0.02em] transition-colors group-hover:text-terra lg:text-[32px]">{value}</span>
      <span className="mt-1 flex items-center gap-1.5 text-sm text-mut">{todo && <span aria-hidden className="size-2 animate-pulse rounded-full bg-terra motion-reduce:animate-none" />}<span className="truncate">{label}</span></span>
    </button>
  );
}

/** The last things tried on, as pictures. */
function Latest() {
  const { t } = useSession();
  const [looks, setLooks] = useState<TriedLook[]>([]);
  useEffect(() => void api<TriedLook[]>("/looks/tried").then((l) => setLooks(l.filter((x) => x.thumb)), () => {}), []);
  if (!looks.length) return null;
  return (
    <section aria-labelledby="latest-h" className="animate-rise">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="latest-h" className="text-[17px] font-bold">{t("twin.latest")}</h2>
        <DetourLink href="/looks" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-mut hover:text-txt">All {looks.length} <Icon name="chevron" className="size-3.5" /></DetourLink>
      </div>
      <ul className="grid grid-cols-4 gap-2.5">
        {looks.slice(0, 4).map((l) => (
          <li key={l.id}>
            <Link href={`/mirror/3d?variant=${l.variant.id}`} aria-label={`Wear ${l.product.title} in ${l.variant.colourName}`} className="press group block aspect-[3/4] overflow-hidden rounded-md bg-fill">
              <img src={l.thumb!} alt="" loading="lazy" className="size-full object-cover object-top transition-transform duration-500 ease-[var(--ease-out)] group-hover:scale-105" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
