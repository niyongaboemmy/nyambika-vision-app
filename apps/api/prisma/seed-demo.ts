/**
 * The looping try-on demo on a garment's page: each garment, really tried on by a demo model.
 *
 * Models: prisma/demo-model-{men,women,women-garden}.png, all AI-generated people (the man carries a signed C2PA
 * record, the women are w2 and w3 of scripts/personas/virtual.py), so no real person is shown. The end of a
 * picture's name says who wears it ("-demo", "-demo-city", "-demo-garden"): the pages read it there (lib/shop.ts).
 *
 * Goes through the try-on service and its quality check like a shopper's look; a picture that fails is not saved.
 * Look at every picture before it ships, and delete a poor one. Skips what exists. Some garments only: pass variant ids,
 * with "id@garden" for the second woman. Run: `pnpm db:seed:demo` (about 90 s a garment on a Mac). Needs the AI gateway and the model.
 */
import { PrismaClient } from "@prisma/client";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import sharp from "sharp";
import "dotenv/config";

const AI = process.env.AI_GATEWAY_URL ?? "http://localhost:8100";
const STORAGE = resolve(process.env.STORAGE_DIR ?? "./storage");

async function main() {
  const prisma = new PrismaClient();
  const [men, women, garden] = ["men", "women", "women-garden"].map((w) => readFileSync(join(__dirname, `demo-model-${w}.png`)).toString("base64"));
  const asked = new Map<string, string | undefined>(process.argv.slice(2).map((a): [string, string | undefined] => [a.split("@")[0], a.split("@")[1]]));
  const variants = await prisma.variant.findMany({
    where: { cutoutPath: { not: null }, product: { status: "PUBLISHED", readiness: "READY" } },
    include: { product: true },
    orderBy: { product: { createdAt: "desc" } },
  });
  for (const v of variants) {
    if (asked.size && !asked.has(v.id)) continue;
    if (!asked.size && (await prisma.mediaAsset.count({ where: { kind: "DEMO", path: { contains: v.id } } }))) continue;
    const second = v.product.audience === "WOMEN" && (asked.size ? asked.get(v.id) === "garden" : Number.parseInt(v.id.slice(-4), 36) % 2 === 1);
    const path = `public/media/${v.product.pageId}/${v.id}-demo${second ? "-garden" : v.product.audience === "WOMEN" ? "-city" : ""}.webp`;
    const file = join(STORAGE, path);
    if (!existsSync(file)) {
      const r = await fetch(`${AI}/v1/tryon`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ twin_b64: second ? garden : v.product.audience === "WOMEN" ? women : men, garment_b64: readFileSync(join(STORAGE, v.cutoutPath!)).toString("base64"), garment_category: v.product.category, tier: "PREVIEW", request_id: `demo-${v.id}` }),
        signal: AbortSignal.timeout(290_000),
      });
      const b = r.ok ? ((await r.json()) as { status: string; image_b64: string | null }) : null;
      console.log(`${v.product.title}, ${v.colourName}: ${b?.status ?? `HTTP ${r.status}`}`);
      if (b?.status !== "DELIVERED" || !b.image_b64) continue;
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, await sharp(Buffer.from(b.image_b64, "base64")).resize({ width: 800 }).webp({ quality: 86 }).toBuffer());
    }
    if (!(await prisma.mediaAsset.count({ where: { path } }))) await prisma.mediaAsset.create({ data: { productId: v.productId, kind: "DEMO", path } });
  }
  await prisma.$disconnect();
}

void main();
