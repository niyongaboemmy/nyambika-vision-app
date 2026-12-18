import type { AiClient } from "../../common/ai.client";
import type { PrismaService } from "../../common/prisma.service";
import type { StorageService } from "../../common/storage.service";
import { inferenceRegion } from "../looks/inference-region";
import type { TwinService } from "../twin/twin.module";
import { slotOf } from "../wardrobe/outfit-rules";

/** A garment to put on a twin: its cut-out and what kind it is. */
export interface Layer { category: string; cutoutPath: string }

export interface Dressed<T extends Layer = Layer> {
  status: "DELIVERED" | "WITHHELD";
  /** The layer the guard held back, so callers can leave it out next time. */
  held?: T;
  image: Buffer | null;
  guard: Record<string, unknown>;
  twinKey: string;
}

interface TryOnResult {
  status: "DELIVERED" | "WITHHELD";
  image_b64: string | null;
  guard: { passed: boolean; reasons: string[] } & Record<string, unknown>;
}

/** What a twin is right now, so a picture made on an older twin is made again. */
export async function twinKeyOf(twins: TwinService, userId: string) {
  const twin = await twins.current(userId);
  return twin ? `${twin.id}:v${twin.version}` : `persona-2:v${twins.personaVersion()}`;
}

/** Skirts go on before tops, and one-piece garments first of all: the order people dress in. */
export function dressingOrder<T extends { category: string }>(layers: T[]): T[] {
  const rank = (c: string) => ({ FULL: 0, BOTTOM: 1, TOP: 2 })[slotOf(c === "t-shirt" ? "top" : c) ?? "TOP"];
  return [...layers].sort((a, b) => rank(a.category) - rank(b.category));
}

/**
 * Dress one person's twin in layers, through the same try-on and quality guard as every look (Wave 3: morning
 * mirror, gift, family). Stops at the first layer the guard holds back.
 */
export async function dress<T extends Layer>(
  deps: { ai: AiClient; twins: TwinService; prisma: PrismaService; storage: StorageService },
  userId: string,
  layers: T[],
  requestId: string,
): Promise<Dressed<T>> {
  const twinKey = await twinKeyOf(deps.twins, userId);
  let image = (await deps.twins.renderSource(userId, 2)).image;
  const region = await inferenceRegion(deps.prisma, userId, null);
  let guard: Record<string, unknown> = {};
  for (const [i, l] of dressingOrder(layers).entries()) {
    const r = await deps.ai.post<TryOnResult>("/v1/tryon", {
      twin_b64: image.toString("base64"),
      garment_b64: (await deps.storage.read(l.cutoutPath)).toString("base64"),
      garment_category: l.category,
      tier: "PREVIEW",
      request_id: `${requestId}:${i}`,
      region,
    });
    guard = r.guard;
    if (r.status !== "DELIVERED" || !r.image_b64) return { status: "WITHHELD", held: l, image: null, guard, twinKey };
    image = Buffer.from(r.image_b64, "base64");
  }
  return { status: "DELIVERED", image, guard, twinKey };
}
