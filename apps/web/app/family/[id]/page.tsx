"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { ShopperSwitch } from "@/components/shopper-switch";
import { Button, ErrorNote, Screen, TopBar, toast } from "@/components/ui";
import { api, rwf } from "@/lib/api";
import { busy } from "@/lib/habits";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

interface Member { id: string; name: string; me: boolean; host: boolean; style: string | null; status: string | null; image: string | null; cutout: string | null; showLook: boolean; shareSizes: boolean; size: string | null }
interface Tailor { pageId: string; name: string; serviceId: string; service: string; fromRwf: number; days: number }
export interface Family {
  id: string;
  title: string;
  date: string | null;
  host: boolean;
  link: string;
  fabric: string;
  colourHex: string;
  members: Member[];
  me: { batchId: string | null; pieceId: string | null; showLook: boolean; shareSizes: boolean };
  ordered: { code: string; status: string } | null;
  tailors: Tailor[];
}

const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

/**
 * Dress the family: everyone's look in the one fabric, in their own cut. Each member picks their style and says what
 * the group and the tailor may see; the host sends one order with everyone's style and size.
 */
export default function FamilyPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useSession();
  const { data, error, setData } = useApi<Family>(`/family/${id}`);
  const [failed, setFailed] = useState<unknown>(null);
  const [sending, setSending] = useState<string | null>(null);

  // Looks still being made: check again until they arrive.
  const making = data?.members.some((m) => busy(m.status));
  useEffect(() => {
    if (!making) return;
    const tick = setInterval(() => void api<Family>(`/family/${id}`).then(setData, () => undefined), 4000);
    return () => clearInterval(tick);
  }, [making, id, setData]);

  async function me(p: Partial<Family["me"]>) {
    try {
      setData(await api<Family>(`/family/${id}/me`, { method: "PATCH", json: p }));
    } catch (e) {
      setFailed(e);
    }
  }
  async function invite() {
    if (!data) return;
    const text = t("family.inviteText").replace("{title}", data.title).replace("{link}", data.link);
    if (navigator.share) await navigator.share({ text }).catch(() => undefined);
    else await navigator.clipboard.writeText(data.link).then(() => toast(t("own.copied")));
  }
  async function order(tl: Tailor) {
    setSending(tl.serviceId);
    setFailed(null);
    try {
      setData(await api<Family>(`/family/${id}/order`, { method: "POST", json: { pageId: tl.pageId, serviceId: tl.serviceId } }));
    } catch (e) {
      setFailed(e);
    } finally {
      setSending(null);
    }
  }

  const mine = data?.members.find((m) => m.me);
  return (
    <Screen className="pb-12">
      <TopBar back title={data?.title ?? t("family.title")} />
      <main className="mx-auto max-w-3xl px-4">
        <ErrorNote error={error ?? failed} />
        {data && (
          <>
            <div className="flex items-center gap-3">
              <img src={data.fabric} alt={t("family.fabric")} className="size-14 shrink-0 rounded-[14px] object-cover ring-1 ring-line" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-mut">{[day(data.date), t(data.members.length === 1 ? "family.person" : "family.people").replace("{n}", String(data.members.length))].filter(Boolean).join(" · ")}</p>
                <p className="text-[15px] font-semibold leading-snug">{t("family.oneFabric")}</p>
              </div>
              <Button onClick={() => void invite()} className="shrink-0"><Icon name="share" className="size-5" /> {t("family.invite")}</Button>
            </div>

            <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {data.members.map((m) => (
                <li key={m.id} className="min-w-0">
                  <div className="relative aspect-[2/3] overflow-hidden rounded-[20px] bg-fill">
                    {m.image ? (
                      <img src={m.image} alt={`${m.name} in ${m.style ?? ""}. AI preview`} className="size-full object-cover object-top" />
                    ) : m.cutout ? (
                      <img src={m.cutout} alt="" className={`absolute inset-[14%] size-[72%] object-contain ${busy(m.status) ? "animate-pulse" : "opacity-80"}`} />
                    ) : null}
                    {!m.image && !m.showLook && !m.me && <span className="absolute inset-x-2 bottom-2 rounded-full bg-[#1c1714]/70 px-2 py-1 text-center text-[11px] font-semibold text-[#fff]">{t("family.private")}</span>}
                    {busy(m.status) && <span aria-hidden className="tw-sheen" />}
                    {m.host && <span className="absolute left-2 top-2 rounded-full bg-[#1c1714]/65 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-[#fff]">{t("family.host")}</span>}
                  </div>
                  <p className="mt-1.5 truncate text-[15px] font-semibold">{m.me ? t("family.you") : m.name}</p>
                  <p className="truncate text-sm text-mut">{[m.style, m.size ? t("family.size").replace("{size}", m.size) : null].filter(Boolean).join(" · ") || " "}</p>
                </li>
              ))}
            </ul>

            {mine && (
              <section aria-labelledby="yours" className="mt-8">
                <h2 id="yours" className="font-display text-[22px] font-bold tracking-[-0.01em]">{t("family.yours")}</h2>
                {data.me.batchId && <Link href={`/own/${data.me.batchId}`} className="press mt-3 flex min-h-12 items-center justify-between rounded-[18px] bg-fill px-4 font-semibold">{t("family.styles")}<Icon name="chevron" className="size-5 text-mut" /></Link>}
                <div className="mt-3 divide-y divide-line overflow-hidden rounded-[18px] bg-fill">
                  <div className="flex items-center gap-3 p-4"><span className="min-w-0 flex-1"><span className="block font-semibold">{t("family.showLook")}</span><span className="block text-sm text-mut">{t("family.showLookSub")}</span></span><ShopperSwitch checked={data.me.showLook} onChange={(v) => void me({ showLook: v })} label={t("family.showLook")} /></div>
                  <div className="flex items-center gap-3 p-4"><span className="min-w-0 flex-1"><span className="block font-semibold">{t("family.shareSizes")}</span><span className="block text-sm text-mut">{t("family.shareSizesSub")}</span></span><ShopperSwitch checked={data.me.shareSizes} onChange={(v) => void me({ shareSizes: v })} label={t("family.shareSizes")} /></div>
                </div>
              </section>
            )}

            {data.host && (
              <section aria-labelledby="order" className="mt-8">
                <h2 id="order" className="font-display text-[22px] font-bold tracking-[-0.01em]">{t("family.order")}</h2>
                {data.ordered ? (
                  <p className="mt-3 flex items-center gap-2 rounded-[18px] bg-fill p-4 font-semibold"><Icon name="checkCircle" className="size-5 text-mint" />{t("family.sent").replace("{code}", data.ordered.code)}</p>
                ) : (
                  <>
                    <p className="mt-1 text-sm text-mut">{t("family.orderSub")}</p>
                    <ul className="mt-3 grid gap-2">
                      {data.tailors.map((tl) => (
                        <li key={tl.serviceId}>
                          <button type="button" disabled={Boolean(sending)} onClick={() => void order(tl)} className="press flex w-full items-center gap-3 rounded-[18px] bg-fill p-4 text-left disabled:opacity-50">
                            <span className="min-w-0 flex-1"><span className="block font-semibold">{tl.name}</span><span className="block text-sm text-mut">{t("own.from").replace("{p}", rwf(tl.fromRwf)).replace("{d}", String(tl.days))} · {tl.service}</span></span>
                            <span className="shrink-0 text-sm font-semibold text-accent">{sending === tl.serviceId ? "…" : t("family.send")}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </Screen>
  );
}
