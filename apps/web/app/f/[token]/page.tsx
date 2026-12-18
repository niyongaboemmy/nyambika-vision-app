"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { ShopperSwitch } from "@/components/shopper-switch";
import { Button, ErrorNote, Screen, TopBar } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

interface Invitation { id: string; title: string; date: string | null; host: string; members: number; fabric: string; joined: boolean }

/** An invitation to dress in one fabric: what it is, who asks, and the member's own say before joining. */
export default function JoinFamily() {
  const { token } = useParams<{ token: string }>();
  const { t } = useSession();
  const router = useRouter();
  const { data, error } = useApi<Invitation>(`/family/invite/${token}`);
  const [showLook, setShowLook] = useState(true);
  const [shareSizes, setShareSizes] = useState(false);
  const [joining, setJoining] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);

  async function join() {
    setJoining(true);
    setFailed(null);
    try {
      const g = await api<{ id: string }>(`/family/invite/${token}`, { method: "POST", json: { showLook, shareSizes } });
      router.push(`/family/${g.id}`);
    } catch (e) {
      setFailed(e);
      setJoining(false);
    }
  }

  return (
    <Screen className="pb-12">
      <TopBar back />
      <main className="mx-auto max-w-md px-4">
        <ErrorNote error={error ?? failed} />
        {data && (
          <>
            <div className="relative overflow-hidden rounded-[28px] shadow-e2">
              <img src={data.fabric} alt={t("family.fabric")} className="aspect-[4/3] w-full object-cover" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1c1714]/85 to-transparent p-5 pt-16 text-[#fff]">
                <p className="text-sm font-semibold opacity-85">{t("family.asks").replace("{host}", data.host)}</p>
                <h1 className="font-display text-[28px] font-black leading-tight">{data.title}</h1>
                <p className="text-sm opacity-85">{[data.date ? new Date(data.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : null, t(data.members === 1 ? "family.person" : "family.people").replace("{n}", String(data.members))].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
            <p className="mt-5 flex items-start gap-3 text-[15px] leading-snug"><Icon name="scissors" className="mt-0.5 size-5 shrink-0 text-accent" />{t("family.joinHow")}</p>
            {data.joined ? (
              <Button className="mt-6 w-full" onClick={() => router.push(`/family/${data.id}`)}>{t("family.open")}</Button>
            ) : (
              <>
                <div className="mt-5 divide-y divide-line overflow-hidden rounded-[18px] bg-fill">
                  <div className="flex items-center gap-3 p-4"><span className="min-w-0 flex-1"><span className="block font-semibold">{t("family.showLook")}</span><span className="block text-sm text-mut">{t("family.showLookSub")}</span></span><ShopperSwitch checked={showLook} onChange={setShowLook} label={t("family.showLook")} /></div>
                  <div className="flex items-center gap-3 p-4"><span className="min-w-0 flex-1"><span className="block font-semibold">{t("family.shareSizes")}</span><span className="block text-sm text-mut">{t("family.shareSizesSub")}</span></span><ShopperSwitch checked={shareSizes} onChange={setShareSizes} label={t("family.shareSizes")} /></div>
                </div>
                <Button className="mt-6 w-full" disabled={joining} onClick={() => void join()}><Icon name="sparkle" className="size-5" /> {joining ? t("family.joining") : t("family.join")}</Button>
              </>
            )}
          </>
        )}
      </main>
    </Screen>
  );
}
