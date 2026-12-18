"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

interface Body { top: number; bottom: number; cx: number; neck_y?: number; hip_y: number }
type Scene = "day" | "garden" | "hall";
const SCENES: { id: Scene; icon: "sun" | "leaf" | "ring"; key: "light.day" | "light.garden" | "light.hall" }[] = [
  { id: "day", icon: "sun", key: "light.day" },
  { id: "garden", icon: "leaf", key: "light.garden" },
  { id: "hall", icon: "ring", key: "light.hall" },
];

/**
 * Light test: the same try-on picture under daylight, an evening garden and a wedding hall's warm lights, made in the
 * browser, no new picture. Light only: colour balance, where the light comes from and how dark the room is. Kept gentle
 * so a colour reads as it would there, never as a different skin tone. One tool on the picture at a time (stage-tool).
 */
export function LightTest({ src, lookId, stacked = true }: { src: string; lookId?: string | null; stacked?: boolean }) {
  const { t } = useSession();
  const [scene, setScene] = useState<Scene | null>(null);
  const [aside, setAside] = useState(false);
  const [body, setBody] = useState<Body | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!lookId) return;
    let live = true;
    void api<{ body: Body | null }>(`/looks/${lookId}/body`).then((r) => live && setBody(r.body), () => undefined);
    return () => { live = false; };
  }, [lookId]);

  useEffect(() => {
    const off = (e: Event) => {
      const tool = (e as CustomEvent<string | null>).detail;
      if (tool === "light") return;
      setAside(Boolean(tool));
      if (tool) setScene(null);
    };
    window.addEventListener("stage-tool", off);
    return () => window.removeEventListener("stage-tool", off);
  }, []);
  useEffect(() => { setScene(null); }, [src]);
  // Closing hands the picture back to the others.
  const opened = useRef(false);
  useEffect(() => {
    if (scene) opened.current = true;
    else if (opened.current) {
      opened.current = false;
      window.dispatchEvent(new CustomEvent("stage-tool", { detail: null }));
    }
  }, [scene]);

  useEffect(() => {
    if (!scene) return;
    const c = canvas.current;
    if (!c) return;
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    let stop = false;
    void img.decode().then(() => {
      if (stop) return;
      const box = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = (c.width = Math.round(box.width * dpr));
      const H = (c.height = Math.round(box.height * dpr));
      light(c.getContext("2d")!, img, W, H, scene, body ?? { top: 0.08, bottom: 0.95, cx: 0.5, neck_y: 0.2, hip_y: 0.5 });
    }, () => setScene(null));
    return () => { stop = true; };
  }, [scene, src, body]);

  function pick(s: Scene | null) {
    if (s && !scene) window.dispatchEvent(new CustomEvent("stage-tool", { detail: "light" }));
    setScene(s);
  }

  if (aside) return null;
  return (
    <>
      {scene && (
        <div className="absolute inset-0 z-10 overflow-hidden rounded-[inherit]">
          <canvas ref={canvas} role="img" aria-label={`${t("light.label")}: ${t(SCENES.find((s) => s.id === scene)!.key)}`} className="pointer-events-none size-full" />
          <div role="radiogroup" aria-label={t("light.label")} className="absolute bottom-[92px] left-1/2 flex -translate-x-1/2 gap-0.5 rounded-full bg-[#1c1714]/55 p-1 backdrop-blur-md">
            {SCENES.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={scene === s.id} onClick={() => pick(s.id)} className={`press inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold transition-colors ${scene === s.id ? "bg-[#fff] text-[#1c1714]" : "text-[#fff]"}`}>
                <Icon name={s.icon} className="size-3.5" /> {t(s.key)}
              </button>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        aria-pressed={Boolean(scene)}
        onClick={() => pick(scene ? null : "garden")}
        className={`press absolute left-3 z-20 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold backdrop-blur-md transition-colors ${scene || !stacked ? "bottom-9" : "bottom-[92px]"} ${scene ? "bg-[#fff] text-[#1c1714]" : "bg-[#1c1714]/55 text-[#fff] hover:bg-[#1c1714]/75"}`}
      >
        <Icon name={scene ? "x" : "sun"} className="size-[18px]" /> {t("light.button")}
      </button>
    </>
  );
}

/** Paints the picture under one kind of light. Blend modes only, so it is quick everywhere and never reads pixels. */
function light(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number, scene: Scene, b: Body) {
  const cx = b.cx * W;
  const chest = ((b.neck_y ?? b.top + (b.hip_y - b.top) * 0.33) * 0.5 + b.hip_y * 0.5) * H;
  const tall = (b.bottom - b.top) * H;
  const layer = (op: GlobalCompositeOperation, paint: CanvasGradient | string, a = 1) => {
    ctx.globalCompositeOperation = op;
    ctx.globalAlpha = a;
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, W, H);
  };
  const radial = (x: number, y: number, r: number, stops: [number, string][]) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [o, c] of stops) g.addColorStop(o, c);
    return g;
  };
  // The picture over itself: brightens or adds contrast without lifting the blacks (a flat colour would fog a face).
  // `mask` keeps it to one place, through a second canvas.
  const self = (op: GlobalCompositeOperation, a: number, mask?: CanvasGradient) => {
    let src: CanvasImageSource = img;
    if (mask) {
      const o = document.createElement("canvas");
      o.width = W;
      o.height = H;
      const x = o.getContext("2d")!;
      x.drawImage(img, 0, 0, W, H);
      x.globalCompositeOperation = "destination-in";
      x.fillStyle = mask;
      x.fillRect(0, 0, W, H);
      src = o;
    }
    ctx.globalCompositeOperation = op;
    ctx.globalAlpha = a;
    ctx.drawImage(src, 0, 0, W, H);
  };
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.drawImage(img, 0, 0, W, H);

  if (scene === "day") {
    // Midday outside: crisper, a touch cooler, brighter from above.
    self("soft-light", 0.35);
    layer("multiply", "rgb(236,243,255)");
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "rgba(0,0,0,1)");
    sky.addColorStop(0.7, "rgba(0,0,0,0.25)");
    sky.addColorStop(1, "rgba(0,0,0,0)");
    self("screen", 0.22, sky);
  } else if (scene === "garden") {
    // Evening garden: low warm sun from one side, cool sky on the other, green from the lawn, the edges falling dark.
    layer("multiply", "rgb(255,226,196)", 1);
    layer("soft-light", radial(W * 1.05, chest - tall * 0.15, W * 1.1, [[0, "rgba(255,170,90,0.75)"], [1, "rgba(255,170,90,0)"]]));
    layer("soft-light", radial(-W * 0.1, chest, W * 0.9, [[0, "rgba(80,110,170,0.55)"], [1, "rgba(80,110,170,0)"]]));
    const lawn = ctx.createLinearGradient(0, H, 0, H * 0.6);
    lawn.addColorStop(0, "rgba(70,130,70,0.45)");
    lawn.addColorStop(1, "rgba(70,130,70,0)");
    layer("soft-light", lawn);
    layer("multiply", radial(cx, chest, Math.max(W, H) * 0.75, [[0.45, "rgba(255,255,255,0)"], [1, "rgba(40,32,40,0.55)"]]));
  } else {
    // Wedding hall: warm tungsten, a soft spot on the guest, the room behind dim.
    self("soft-light", 0.3);
    layer("multiply", "rgb(255,208,150)");
    layer("multiply", radial(cx, chest, Math.max(W, H) * 0.7, [[0.35, "rgba(255,255,255,0)"], [1, "rgba(60,36,20,0.7)"]]));
    self("screen", 0.35, radial(cx, chest - tall * 0.1, tall * 0.5, [[0, "rgba(0,0,0,1)"], [1, "rgba(0,0,0,0)"]]));
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}
