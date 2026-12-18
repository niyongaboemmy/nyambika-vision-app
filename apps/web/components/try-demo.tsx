"use client";

import { useEffect, useState } from "react";
import { BodyGuide } from "@/components/body-guide";
import { Icon, type IconName } from "@/components/icons";
import { useSession } from "@/lib/session";
import { modelPhoto } from "@/lib/shop";

/**
 * How trying on works, in eleven seconds and on a loop, over the garment's own picture: a photo, this garment, the
 * result. With `result` it is a real try-on on the demo model; without, the garment lands on an outline. CSS only, so
 * the page itself stays idle. It waits for its pictures, and is not shown to people who prefer no motion.
 */
export function TryDemo({ cutout, result }: { cutout: string; result: string | null }) {
  const { t } = useSession();
  const model = modelPhoto(result ?? "");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    setReady(false);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    void Promise.all([cutout, ...(result ? [model, result] : [])].map((src) => Object.assign(new Image(), { src }).decode()))
      .then(() => on && setReady(true), () => {});
    return () => void (on = false);
  }, [cutout, result, model]);
  if (!ready) return null;
  const steps: [IconName, string][] = [["camera", t("try.photo")], ["hanger", t("try.garment")], ["sparkle", t("try.result")]];
  return (
    <div aria-hidden className={`demo pointer-events-none absolute inset-0 overflow-hidden ${result ? "" : "demo-outline"}`}>
      <div className="demo-person absolute inset-0">
        {result ? (
          <img src={model} alt="" className="size-full object-cover object-top" />
        ) : (
          <div className="grid size-full place-items-center bg-[radial-gradient(70%_60%_at_50%_38%,#3a322c,#171310)]"><BodyGuide className="h-[84%]" /></div>
        )}
      </div>
      <img src={cutout} alt="" className="demo-garment absolute inset-0 size-full object-contain" />
      {result && <img src={result} alt="" className="demo-result absolute inset-0 size-full object-cover object-top" />}
      <span className="demo-beam absolute inset-0" />
      {result && <span className="demo-person absolute right-3 top-14 inline-flex items-center gap-1 rounded-full bg-[#1c1714]/65 px-2.5 py-1 text-xs font-semibold text-[#fff]">AI model</span>}
      {steps.map(([icon, label], i) => (
        <span key={icon} className="demo-step absolute inset-x-0 bottom-[94px] mx-auto flex w-fit h-10 items-center gap-2 rounded-full bg-[#fff] pl-1.5 pr-4 text-sm font-bold text-[#1c1714] shadow-e2" style={{ animationName: `demo-step-${i + 1}` }}>
          <span className="grid size-7 place-items-center rounded-full bg-[#1c1714] text-[#f2b84b]"><Icon name={icon} className="size-4" /></span>
          {label}
        </span>
      ))}
    </div>
  );
}
