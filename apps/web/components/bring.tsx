"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { toast } from "@/components/kit";
import { bring, type Bring } from "@/lib/own";
import { useSession } from "@/lib/session";

const WAYS: { kind: Bring; icon: IconName; title: "bring.snap" | "bring.fabric" | "bring.closet"; sub: "bring.snapSub" | "bring.fabricSub" | "bring.closetSub"; reading: "bring.readSnap" | "bring.readFabric" | "bring.readCloset" }[] = [
  { kind: "snap", icon: "camera", title: "bring.snap", sub: "bring.snapSub", reading: "bring.readSnap" },
  { kind: "fabric", icon: "scissors", title: "bring.fabric", sub: "bring.fabricSub", reading: "bring.readFabric" },
  { kind: "closet", icon: "hanger", title: "bring.closet", sub: "bring.closetSub", reading: "bring.readCloset" },
];

/**
 * Bring your own: a photo of clothes seen anywhere (Snap anything), of a fabric (Fabric to outfit), or of clothes laid
 * out at home (Closet in a minute). The photo is read while it shows being scanned; then its page opens.
 */
export function BringRow({ className = "" }: { className?: string }) {
  const { t } = useSession();
  const router = useRouter();
  const [reading, setReading] = useState<{ kind: Bring; photo: string } | null>(null);
  useEffect(() => () => { if (reading) URL.revokeObjectURL(reading.photo); }, [reading]);

  async function send(kind: Bring, file: File) {
    setReading({ kind, photo: URL.createObjectURL(file) });
    try {
      const r = await bring(kind, file);
      router.push(kind === "closet" ? `/closet?added=${r.batchId}` : `/own/${r.batchId}`);
    } catch (e) {
      toast((e as Error).message);
      setReading(null);
    }
  }

  const way = WAYS.find((w) => w.kind === reading?.kind);
  return (
    <>
      <div className={`grid grid-cols-3 gap-2.5 ${className}`}>
        {WAYS.map((w) => (
          <label key={w.kind} className="press btn-soft group relative flex cursor-pointer flex-col items-start gap-2 rounded-[20px] p-3 focus-within:outline focus-within:outline-2 focus-within:outline-terra">
            <span className="grid size-10 place-items-center rounded-full bg-fill text-accent transition-transform group-hover:scale-105"><Icon name={w.icon} className="size-5" /></span>
            <span className="min-w-0">
              <span className="block text-[15px] font-bold leading-tight">{t(w.title)}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-muted">{t(w.sub)}</span>
            </span>
            <input type="file" accept="image/*" aria-label={t(w.title)} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void send(w.kind, f); }} />
          </label>
        ))}
      </div>
      {reading && way && (
        <div role="status" aria-live="polite" className="fixed inset-0 z-[70] grid animate-fade place-items-center bg-[#0e1016]/80 p-6 backdrop-blur-md">
          <div className="grid w-full max-w-sm justify-items-center gap-5">
            <div className="scan-frame relative aspect-[3/4] w-full overflow-hidden rounded-[28px] bg-[#1c1714] shadow-e3">
              <img src={reading.photo} alt="" className="size-full object-cover" />
              <span aria-hidden className="scan-line absolute inset-x-0" />
              <span aria-hidden className="scan-corners absolute inset-4" />
            </div>
            <p className="text-center text-[17px] font-semibold text-[#fff]">{t(way.reading)}</p>
          </div>
        </div>
      )}
    </>
  );
}
