"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/kit";
import { ErrorNote, Screen, TopBar } from "@/components/ui";
import { WoreIt } from "@/components/wore-it";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { bring, type OwnPiece } from "@/lib/own";
import { useSession } from "@/lib/session";

const KINDS = ["top", "shirt", "skirt", "dress"] as const;
const KIND_KEY = { top: "own.kTop", shirt: "own.kShirt", skirt: "own.kSkirt", dress: "own.kDress" } as const;

/**
 * Closet in a minute: clothes laid out at home, one photo, each piece cut out and labelled. A wrong label is one tap
 * to fix. Shop pieces then say what they go with (garment page). Private to the shopper.
 */
function Closet() {
  const { t } = useSession();
  const added = useSearchParams().get("added");
  const router = useRouter();
  const { data, error, reload, setData } = useApi<OwnPiece[]>("/own/closet");
  const [reading, setReading] = useState(false);

  async function add(file: File) {
    setReading(true);
    try {
      const r = await bring("closet", file);
      router.replace(`/closet?added=${r.batchId}`);
      await reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setReading(false);
    }
  }
  async function kind(p: OwnPiece, category: string) {
    setData((d) => d && d.map((x) => (x.id === p.id ? { ...x, category } : x)));
    try {
      await api(`/own/${p.id}`, { method: "PATCH", json: { category, title: t(KIND_KEY[category as keyof typeof KIND_KEY]) } });
    } catch (e) {
      toast((e as Error).message);
      void reload();
    }
  }
  async function remove(p: OwnPiece) {
    setData((d) => d && d.filter((x) => x.id !== p.id));
    await api(`/own/${p.id}`, { method: "DELETE" }).catch(() => reload());
  }

  const fresh = data?.filter((p) => p.batchId === added) ?? [];
  const rest = data?.filter((p) => p.batchId !== added) ?? [];
  return (
    <Screen>
      <TopBar back title={t("own.closet")} />
      <div className="px-4 pb-24 lg:px-0">
        <label className={`press btn-soft flex cursor-pointer items-center gap-3 rounded-[22px] p-3 focus-within:outline focus-within:outline-2 focus-within:outline-terra ${reading ? "pointer-events-none opacity-60" : ""}`}>
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-fill text-accent"><Icon name={reading ? "hourglass" : "camera"} className={`size-6 ${reading ? "animate-pulse" : ""}`} /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{t(reading ? "bring.readCloset" : "own.addPhoto")}</span>
            <span className="block text-sm text-mut">{t("own.addHow")}</span>
          </span>
          <input type="file" accept="image/*" aria-label={t("own.addPhoto")} className="sr-only" disabled={reading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f); }} />
        </label>

        <ErrorNote error={error} onRetry={() => void reload()} />
        {fresh.length > 0 && <Grid title={t("own.justAdded").replace("{n}", String(fresh.length))} pieces={fresh} onKind={kind} onRemove={remove} fresh />}
        {rest.length > 0 && <Grid title={t("own.yourCloset")} pieces={rest} onKind={kind} onRemove={remove} />}
        {data && !data.length && (
          <div className="mt-10 grid justify-items-center gap-2 text-center">
            <Icon name="hanger" className="size-9 text-mut" />
            <p className="font-semibold">{t("own.emptyCloset")}</p>
            <p className="max-w-xs text-sm text-mut">{t("own.goesWithHow")}</p>
          </div>
        )}
      </div>
    </Screen>
  );
}

function Grid({ title, pieces, onKind, onRemove, fresh = false }: { title: string; pieces: OwnPiece[]; onKind: (p: OwnPiece, k: string) => void; onRemove: (p: OwnPiece) => void; fresh?: boolean }) {
  const { t } = useSession();
  return (
    <section className="mt-7">
      <h2 className="text-lg font-bold">{title}</h2>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {pieces.map((p, i) => (
          <li key={p.id} className={`group rounded-[20px] bg-fill p-2 ${fresh ? "animate-rise" : ""}`} style={{ animationDelay: `${i * 70}ms` }}>
            <div className="relative aspect-square overflow-hidden rounded-[14px] bg-surface">
              <img src={p.cutout} alt={p.title} className="absolute inset-[10%] size-[80%] object-contain drop-shadow-md" />
              <span aria-hidden className="absolute bottom-2 left-2 size-4 rounded-full ring-2 ring-surface" style={{ background: p.colourHex }} />
              <WoreIt source="OWN" id={p.id} round className="absolute bottom-1.5 right-1.5" />
              <button type="button" onClick={() => onRemove(p)} aria-label={`${t("own.remove")} ${p.title}`} className="press absolute right-1 top-1 grid size-9 place-items-center rounded-full text-mut opacity-70 hover:bg-fill hover:text-txt group-hover:opacity-100"><Icon name="x" className="size-4" /></button>
            </div>
            <div role="radiogroup" aria-label={`${t("own.kind")} · ${p.title}`} className="mt-2 grid grid-cols-4 gap-1">
              {KINDS.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={p.category === k || (k === "top" && p.category === "t-shirt")} onClick={() => onKind(p, k)} className={`min-h-9 rounded-full text-[12px] font-semibold transition-colors ${p.category === k || (k === "top" && p.category === "t-shirt") ? "bg-[#f5e3d6] text-[#7a3014]" : "text-mut hover:bg-surface"}`}>
                  {t(KIND_KEY[k])}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function ClosetPage() {
  return <Suspense><Closet /></Suspense>;
}
