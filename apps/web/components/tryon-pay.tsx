"use client";

import { useEffect, useState } from "react";
import { Chip, Spinner } from "@/components/ui";
import { api, rwf } from "@/lib/api";
import { useSession } from "@/lib/session";

/** Pays for one more try-on with Mobile Money. Shown only when the super admin has set a price (free by default). */
export function TryOnPay({ priceRwf, onPaid }: { priceRwf: number; onPaid?: () => void }) {
  const { me, t } = useSession();
  const [wallet, setWallet] = useState<"MTN_MOMO" | "AIRTEL_MONEY">("MTN_MOMO");
  const [pass, setPass] = useState<{ id: string; status: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const waiting = pass?.status === "PENDING";
  useEffect(() => {
    if (!pass || pass.status !== "PENDING") return;
    const id = setInterval(() => {
      api<{ id: string; status: string }>(`/tryon/passes/${pass.id}`).then((p) => {
        if (p.status === "PENDING") return;
        setPass(p);
        if (p.status === "SUCCESSFUL") onPaid?.();
        else setError(t("pay.failed"));
      }, () => {});
    }, 2000);
    return () => clearInterval(id);
  }, [pass, onPaid, t]);
  async function pay() {
    setError(null);
    try {
      setPass(await api("/tryon/passes", { method: "POST", json: { payerPhone: me!.phone, wallet } }));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (!me) return null;
  if (pass?.status === "SUCCESSFUL") return <p role="status" className="text-sm font-semibold">{t("pay.ready")}</p>;
  return (
    <div className="w-full space-y-3">
      {!waiting && (
        <div role="group" aria-label="Mobile Money" className="flex flex-wrap gap-2">
          <Chip active={wallet === "MTN_MOMO"} onClick={() => setWallet("MTN_MOMO")}><span aria-hidden className="size-2.5 rounded-full bg-[#ffcb05]" /> MTN</Chip>
          <Chip active={wallet === "AIRTEL_MONEY"} onClick={() => setWallet("AIRTEL_MONEY")}><span aria-hidden className="size-2.5 rounded-full bg-[#e40000]" /> Airtel</Chip>
        </div>
      )}
      <button type="button" disabled={waiting} onClick={() => void pay()} className="press grad-cta inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 font-semibold">
        {waiting ? <><Spinner className="size-4 border-white/40 border-t-white" /> {t("pay.wait")}</> : t("pay.pay").replace("{p}", rwf(priceRwf))}
      </button>
      {error && <p role="alert" className="text-sm font-medium">{error}</p>}
    </div>
  );
}
