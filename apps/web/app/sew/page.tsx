"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/kit";
import { ErrorNote, Screen, TopBar } from "@/components/ui";
import { api } from "@/lib/api";
import { bring } from "@/lib/own";
import { useSession } from "@/lib/session";
import type { SewMine } from "@/lib/sew";
import { useApi } from "@/lib/use-api";

/**
 * Have it sewn: a photo of a garment (on its own, or worn by someone). It goes on their twin, the measurements to sew
 * it are worked out, and it goes to a tailor as a private link. Below, what they have sent.
 */
export default function SewPage() {
  const { me, t } = useSession();
  const router = useRouter();
  const { data, error, reload, setData } = useApi<SewMine[]>(me ? "/sew" : null);
  const [photo, setPhoto] = useState<string | null>(null);

  async function add(file: File) {
    setPhoto(URL.createObjectURL(file));
    try {
      const r = await bring("snap", file);
      router.push(`/own/${r.batchId}?sew=1`);
    } catch (e) {
      toast((e as Error).message);
      setPhoto(null);
    }
  }
  async function back(id: string) {
    setData((d) => d && d.map((x) => (x.id === id ? { ...x, live: false } : x)));
    await api(`/sew/${id}`, { method: "DELETE" }).catch(() => reload());
  }
  async function share(s: SewMine) {
    if (navigator.share) return void navigator.share({ title: s.title, url: s.link }).catch(() => {});
    await navigator.clipboard.writeText(s.link);
    toast(t("lib.copied"));
  }

  return (
    <Screen className="pb-16">
      <TopBar back title={t("sew.title")} />
      <main className="mx-auto max-w-xl px-4">
        <label className="press relative block cursor-pointer overflow-hidden rounded-[28px] bg-[#1c1714] p-6 text-[#fff] focus-within:outline focus-within:outline-2 focus-within:outline-terra">
          <span className="grid size-14 place-items-center rounded-full bg-[#fff]/12"><Icon name="camera" className="size-7" /></span>
          <span className="mt-4 block font-display text-[24px] font-bold leading-tight">{t("sew.photo")}</span>
          <span className="mt-1 block text-[15px] text-[#fff]/75">{t("sew.photoSub")}</span>
          <ol className="mt-5 grid grid-cols-3 gap-2 text-[12.5px] font-semibold">
            {([["mirror", "sew.step1"], ["ruler", "sew.step2"], ["send", "sew.step3"]] as const).map(([icon, key]) => (
              <li key={key} className="grid justify-items-center gap-1.5 rounded-[16px] bg-[#fff]/10 px-1 py-2.5 text-center leading-tight"><Icon name={icon} className="size-5" /><span>{t(key)}</span></li>
            ))}
          </ol>
          <input type="file" accept="image/*" aria-label={t("sew.photo")} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f); }} />
        </label>

        <ErrorNote error={error} onRetry={() => void reload()} />
        {data && data.length > 0 && (
          <section aria-labelledby="sent-h" className="mt-8">
            <h2 id="sent-h" className="text-lg font-bold">{t("sew.sent")}</h2>
            <ul className="mt-3 grid gap-2">
              {data.map((s) => (
                <li key={s.id} className={`flex items-center gap-3 rounded-[20px] bg-fill p-2 pr-3 ${s.live ? "" : "opacity-60"}`}>
                  <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-[14px] bg-surface">{s.cutout && <img src={s.cutout} alt="" className="size-12 object-contain" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{s.title}{s.toName ? ` · ${s.toName}` : ""}</span>
                    <span className={`block text-[13px] ${s.openedAt && s.live ? "font-semibold text-[#2e7d4f]" : "text-mut"}`}>{t(!s.live ? "sew.taken" : s.openedAt ? "sew.opened" : "sew.notOpened")}</span>
                  </span>
                  {s.live && (
                    <>
                      <button type="button" onClick={() => void share(s)} aria-label={t("sew.shareLink")} className="press grid size-11 place-items-center rounded-full hover:bg-surface"><Icon name="share" className="size-5" /></button>
                      <button type="button" onClick={() => void back(s.id)} aria-label={t("sew.takeBack")} className="press grid size-11 place-items-center rounded-full text-mut hover:bg-surface"><Icon name="x" className="size-5" /></button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {photo && (
        <div role="status" aria-live="polite" className="fixed inset-0 z-[70] grid animate-fade place-items-center bg-[#0e1016]/80 p-6 backdrop-blur-md">
          <div className="grid w-full max-w-sm justify-items-center gap-5">
            <div className="scan-frame relative aspect-[3/4] w-full overflow-hidden rounded-[28px] bg-[#1c1714] shadow-e3">
              <img src={photo} alt="" className="size-full object-cover" />
              <span aria-hidden className="scan-line absolute inset-x-0" />
              <span aria-hidden className="scan-corners absolute inset-4" />
            </div>
            <p className="text-center text-[17px] font-semibold text-[#fff]">{t("bring.readSnap")}</p>
          </div>
        </div>
      )}
    </Screen>
  );
}
