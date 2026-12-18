/**
 * Runs the person model in a background worker. The engine blocks while it works and can abort outright on some
 * devices; on the page itself that freezes everything, here it only costs the cut-out. Always settles: a result,
 * or null after an error or the time limit.
 */
export interface Found {
  landmarks: { x: number; y: number }[];
  mask: { data: Float32Array; width: number; height: number };
}

/** The worker's whole source (a blob worker needs no bundler support). */
const WORKER_SOURCE = `
self.onmessage = async (e) => {
  const { base, model, pixels } = e.data;
  try {
    const m = await import(base + "/vision_bundle.mjs");
    const files = await m.FilesetResolver.forVisionTasks(base + "/wasm");
    // GPU: in CPU mode this engine version aborts as soon as it is asked for an outline.
    const lm = await m.PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: model, delegate: "GPU" },
      canvas: new OffscreenCanvas(1, 1), runningMode: "IMAGE", numPoses: 1, outputSegmentationMasks: true,
    });
    const r = lm.detect(pixels);
    const k = r.segmentationMasks && r.segmentationMasks[0];
    if (!k || !r.landmarks[0]) return self.postMessage(null);
    const data = Float32Array.from(k.getAsFloat32Array());
    self.postMessage({ landmarks: r.landmarks[0].map((p) => ({ x: p.x, y: p.y })), mask: { data, width: k.width, height: k.height } }, [data.buffer]);
  } catch (err) {
    self.postMessage(null);
  }
};`;

const LIMIT_MS = 20_000;

export function findPerson(pixels: ImageData, base: string, model: string, limit = LIMIT_MS): Promise<Found | null> {
  return new Promise((resolve) => {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return resolve(null);
    const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
    const worker = new Worker(url);
    const done = (r: Found | null) => {
      clearTimeout(timer);
      // Ending the worker frees the engine and its memory in every case; it is never closed by hand.
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(r);
    };
    const timer = setTimeout(() => done(null), limit);
    worker.onmessage = (e: MessageEvent<Found | null>) => done(e.data);
    worker.onerror = () => done(null);
    worker.postMessage({ base, model: new URL(model, window.location.origin).href, pixels });
  });
}
