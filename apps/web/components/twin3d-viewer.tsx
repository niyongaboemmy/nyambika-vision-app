"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Pose } from "@/lib/twin3d";
import { hasWebGL2, loadModelViewer, prefersReducedMotion } from "@/lib/xr";
import { Icon } from "@/components/icons";
// The <model-viewer> JSX typing is declared once in components/xr-viewer.tsx (E27).

interface MV extends HTMLElement {
  model?: { materials: { name: string; pbrMetallicRoughness: { baseColorFactor: [number, number, number, number]; setBaseColorFactor(c: [number, number, number, number]): void } }[] };
  cameraOrbit: string;
  getCameraOrbit(): { theta: number; phi: number; radius: number };
  play(o?: { repetitions?: number }): void;
  loaded?: boolean;
}

const ORBIT = "0deg 82deg 105%";

/**
 * 3D twin stage (E33/E34, FR-AVA-04, FR-FIT-01): the skinned avatar (optionally dressed) on <model-viewer>,
 * spinning on a lit studio disc, with Idle / Turn / Walk clips from the avatar skeleton. Without WebGL2 it shows
 * the server-side render (poster) instead, so low-end phones still see their twin.
 */
/** How much the studio lighting has to be taken back on skin (linear light). */
const SKIN_LIGHT = 0.6;

export function Twin3dViewer({
  src,
  poster,
  alt,
  pose,
  spin,
  label,
  busy,
  onLoaded,
  badge = "3D twin · 360°",
}: {
  src: string;
  poster: string | null;
  alt: string;
  pose: Pose;
  spin: boolean;
  label: string;
  busy?: string | null;
  onLoaded?: () => void;
  /** Top-left chip; defaults to the 3D twin label. */
  badge?: string;
}) {
  const ref = useRef<MV | null>(null);
  const [ready, setReady] = useState(false);
  const [noGL, setNoGL] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(prefersReducedMotion());
    if (!hasWebGL2()) {
      setNoGL(true);
      return;
    }
    let live = true;
    loadModelViewer()
      .then(() => live && setReady(true))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onLoad = () => {
      // The studio light brightens colours; skin has to look like the tone it was read from.
      for (const m of el.model?.materials ?? []) {
        if (m.name !== "skin") continue;
        const [r, g, b, a] = m.pbrMetallicRoughness.baseColorFactor;
        m.pbrMetallicRoughness.setBaseColorFactor([r * SKIN_LIGHT, g * SKIN_LIGHT, b * SKIN_LIGHT, a]);
      }
      setLoaded(true);
      onLoaded?.();
    };
    const onError = () => setFailed(true);
    el.addEventListener("load", onLoad);
    el.addEventListener("error", onError);
    return () => {
      el.removeEventListener("load", onLoad);
      el.removeEventListener("error", onError);
    };
  }, [ready, onLoaded]);

  // A new GLB (dressed / colour / size) keeps the camera where the shopper left it.
  useEffect(() => setLoaded(false), [src]);
  useEffect(() => {
    if (loaded && !reduced) ref.current?.play();
  }, [pose, loaded, reduced]);

  const turn = (deg: number) => {
    const el = ref.current;
    if (!el) return;
    const o = el.getCameraOrbit();
    el.cameraOrbit = `${(o.theta * 180) / Math.PI + deg}deg ${(o.phi * 180) / Math.PI}deg ${o.radius}m`;
  };

  const fallback = noGL || failed;
  // The still render has no load event; release any "dressing…" overlay as soon as it is shown.
  useEffect(() => {
    if (fallback) onLoaded?.();
  }, [src, fallback, onLoaded]);
  const autoRotate = spin && !reduced && pose !== "Turn";
  return (
    <div className="relative isolate h-[min(60dvh,560px)] w-full overflow-hidden rounded-[28px] shadow-e2 lg:h-[clamp(460px,calc(100dvh-300px),720px)]" data-testid="twin3d-stage">
      {/* A lit photo studio: seamless backdrop, floor falling away. Same tone as the still render (avatar_providers.STUDIO). */}
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_55%_at_50%_42%,#f4f0ea,transparent_75%),linear-gradient(180deg,#e8e3dc_0%,#e8e3dc_70%,#d9d2c8_86%,#e0dad1_100%)]" />
      <div aria-hidden className={`absolute inset-x-0 bottom-[5%] mx-auto h-[8%] w-[min(46%,300px)] rounded-[50%] bg-[radial-gradient(closest-side,rgba(40,30,22,.28),transparent)] ${busy ? "animate-pulse" : ""}`} />
      {fallback ? (
        <figure className="absolute inset-0 grid place-items-center p-4">
          {poster ? <img src={poster} alt={alt} className="max-h-full max-w-full rounded-3xl object-contain" /> : <div className="skeleton h-3/4 w-1/2 rounded-[40px]" />}
          <figcaption className="absolute inset-x-4 bottom-3 text-center text-xs text-[#5c5148]">
            {failed ? "3D couldn't start · still view" : "3D needs a newer browser · still view"}
          </figcaption>
        </figure>
      ) : ready ? (
        <model-viewer
          ref={ref as never}
          src={src}
          poster={poster ?? undefined}
          alt={alt}
          camera-controls=""
          touch-action="pan-y"
          camera-orbit={ORBIT}
          min-camera-orbit="auto 40deg 70%"
          max-camera-orbit="auto 100deg 170%"
          camera-target="auto auto auto"
          interpolation-decay="140"
          auto-rotate={autoRotate ? "" : undefined}
          auto-rotate-delay="400"
          rotation-per-second="22deg"
          interaction-prompt="none"
          animation-name={pose}
          autoplay={!reduced}
          shadow-intensity="0.9"
          shadow-softness="0.9"
          exposure={1.12}
          environment-image="neutral"
          tone-mapping="neutral"
          loading="eager"
          tabIndex={0}
          style={{ width: "100%", height: "100%", background: "transparent", "--poster-color": "transparent", "--progress-bar-color": "transparent" } as CSSProperties}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center" role="status" aria-label="Loading 3D twin">
          {poster ? <img src={poster} alt="" className="max-h-[86%] animate-pulse object-contain opacity-80" /> : <div className="skeleton h-3/4 w-1/3 rounded-[40px]" />}
        </div>
      )}
      {busy && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center" role="status">
          <span className="glass rounded-full px-4 py-2 text-sm font-semibold">{busy}</span>
        </div>
      )}
      <span className="pointer-events-none absolute theme-media left-3 top-3 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold text-[#fff] backdrop-blur"><Icon name="cube" className="size-3.5" />{badge}</span>
      <span className="pointer-events-none absolute theme-media right-3 top-3 inline-flex items-center gap-1 max-sm:bottom-4 max-sm:left-3 max-sm:right-auto max-sm:top-auto whitespace-nowrap rounded-full bg-black/55 px-2.5 py-1.5 text-[11px] font-semibold text-[#fff] backdrop-blur"><Icon name="sparkle" className="size-3" /> {label}</span>
      {!fallback && (
        <div className="absolute bottom-4 right-3 flex flex-col gap-2">
          <button aria-label="Turn left" onClick={() => turn(-45)} className="hit press grid size-10 place-items-center rounded-full bg-[#fff]/90 text-[#1c1714] shadow-e1"><Icon name="rotate" className="size-5 -scale-x-100" /></button>
          <button aria-label="Turn right" onClick={() => turn(45)} className="hit press grid size-10 place-items-center rounded-full bg-[#fff]/90 text-[#1c1714] shadow-e1"><Icon name="rotate" className="size-5" /></button>
        </div>
      )}
    </div>
  );
}
