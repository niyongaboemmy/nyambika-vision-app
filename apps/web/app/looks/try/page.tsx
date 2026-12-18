"use client";

import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Suspense, useEffect, useRef, useState } from "react";
import { LooksSkeleton } from "@/components/look-material";
const LimitState = dynamic(() => import("@/components/limit-state").then((m) => m.LimitState), { ssr: false }); // error-only
import { BackButton, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import type { Look } from "@/lib/looks";
import { useSession } from "@/lib/session";
import { useLook } from "@/lib/use-look";

// JS budget pass: the look card and hold-to-buy load in parallel with the try-on request (see /looks/[sessionId]).
const loadLookView = () => import("@/components/look-view");
const loadHoldToBuy = () => import("@/components/hold-to-buy");
const LookView = dynamic(() => loadLookView().then((m) => m.LookView), { ssr: false, loading: () => <LooksSkeleton /> });
const HoldToBuy = dynamic(() => loadHoldToBuy().then((m) => m.HoldToBuy), { ssr: false });

function TryOn() {
  const variantId = useSearchParams().get("variant");
  const { me, loading } = useSession();
  const router = useRouter();
  const [initial, setInitial] = useState<Look | null>(null);
  const [error, setError] = useState<unknown>(null);
  const started = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => { started.current = false; setError(null); setAttempt((n) => n + 1); };
  const { look, save, variant } = useLook(initial);

  useEffect(() => {
    if (loading) return;
    if (!me) return router.replace(`/signin?next=${encodeURIComponent(`/looks/try?variant=${variantId}`)}`);
    if (!variantId || started.current) return;
    started.current = true;
    void loadLookView();
    void loadHoldToBuy();
    api<Look>("/looks/try", { method: "POST", json: { variantId } }).then(setInitial).catch(setError);
  }, [loading, me, variantId, router, attempt]);

  // No garment named: the try-on tab is where garments are picked.
  useEffect(() => { if (!variantId && !loading && me) router.replace("/mirror/3d"); }, [variantId, loading, me, router]);

  if (error) return <Screen><div className="mx-auto max-w-md space-y-4 p-6 pt-8"><BackButton fallback="/" className="glass press grid size-11 place-items-center rounded-full" /><LimitState error={error} onRetry={retry} /></div></Screen>;
  if (!variantId) return <LooksSkeleton />;
  if (!look) return <LooksSkeleton />;
  return (
    <div className="theme-media mx-auto h-dvh w-full max-w-[480px] bg-black md:max-w-[576px] lg:max-w-none">
      <LookView look={look} onSave={save} onVariant={variant}><HoldToBuy look={look} /></LookView>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <TryOn />
    </Suspense>
  );
}
