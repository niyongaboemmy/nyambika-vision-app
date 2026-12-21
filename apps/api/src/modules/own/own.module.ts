import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Logger, NotFoundException, OnModuleInit, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Prisma, type OwnPiece } from "@prisma/client";
import { suitsShopper, type Audience } from "@nyambika/contracts";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AiClient } from "../../common/ai.client";
import { audiencesFor, wearsOf } from "../../common/audience";
import { AuthUser, CurrentUser, Public } from "../../common/auth";
import { ConsentService } from "../../common/consent.service";
import { MessagingService } from "../../common/messaging.service";
import { MeteringService } from "../../common/metering.service";
import { aiSpend, generations } from "../../common/metrics";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { parse } from "../../common/zod";
import { config } from "../../config";
import { GenerationService } from "../looks/generation.service";
import { inferenceRegion } from "../looks/inference-region";
import { PilotService } from "../pilot/pilot.service";
import { TwinService } from "../twin/twin.module";
import { harmony, slotOf } from "../wardrobe/outfit-rules";

/**
 * Garments people bring (Wave 2, docs/business/tryon-magic-features.md):
 * - Snap anything: the clothes someone is wearing in a photo, on your twin, with what is for sale like it and the
 *   tailors who can make it. Only the garment is kept; the person in the photo never is.
 * - Fabric to outfit: a fabric photo cut into a few local styles for your gender, each on your twin, with a tailor.
 * - Closet in a minute: one photo of clothes laid out becomes pieces in your closet; shop pieces then say what they
 *   go with.
 * - Try-on on WhatsApp (whatsapp.controller.ts) sends a photo through `snap` and replies with the look.
 * Looks render on the generation queue (job "own"), through the same try-on and guard as catalogue pieces.
 */
export const OWN_JOB = "own";

type Part = { category: string; cutoutPath: string };
interface AiPiece { category: string; colour: string; share: number; embedding: number[]; cutout_b64: string }
interface TryOnResult {
  status: "DELIVERED" | "WITHHELD";
  image_b64: string | null;
  guard: { passed: boolean; reasons: string[] };
  c2pa: { manifest: Record<string, unknown>; signature: string; sha256: string } | null;
  model_version: string;
}

/** Who a garment class is cut for: dresses and skirts for women, the rest for anyone. */
const AUDIENCE: Record<string, Audience> = { dress: "WOMEN", skirt: "WOMEN", set: "WOMEN" };
const NAME: Record<string, string> = { dress: "Dress", top: "Top", skirt: "Skirt", shirt: "Shirt", "t-shirt": "Tee", set: "The whole outfit" };

/**
 * Fabric styles: plain catalogue garments whose shape (and folds) a fabric is put on. Found by product title and
 * colour, so they survive a reseed. Parts are listed bottom first, as they are put on.
 */
const STYLES: { key: string; label: string; audience: Audience; parts: { category: string; title: string; colour: string }[] }[] = [
  { key: "a-line-dress", label: "A-line dress", audience: "WOMEN", parts: [{ category: "dress", title: "Ineza A-line dress", colour: "Cream floral" }] },
  { key: "top-skirt", label: "Top and skirt", audience: "WOMEN", parts: [{ category: "skirt", title: "Nyamirambo A-line skirt", colour: "Khaki" }, { category: "top", title: "Plain cotton tee", colour: "Sky" }] },
  { key: "shirt", label: "Shirt", audience: "MEN", parts: [{ category: "shirt", title: "Point-collar office shirt", colour: "Petrol blue" }] },
  { key: "tee", label: "Tee", audience: "UNISEX", parts: [{ category: "top", title: "Plain cotton tee", colour: "Sky" }] },
];

const Edit = z.object({
  title: z.string().trim().min(1).max(60).optional(),
  category: z.enum(["dress", "top", "skirt", "shirt", "t-shirt"]).optional(),
  owned: z.boolean().optional(),
});

const slotCategory = (c: string) => (c === "t-shirt" ? "top" : c);

/** How close two colours look, 1 the same to 0 far apart (RGB distance, scaled to the cube's diagonal). */
export function closeness(a: string, b: string) {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.replace("#", "").padEnd(7, "0").slice(i - 1, i + 1), 16) || 0);
  const [x, y] = [rgb(a), rgb(b)];
  return 1 - Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 441.7;
}

@Injectable()
export class OwnService implements OnModuleInit {
  private log = new Logger("Own");

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private ai: AiClient,
    private twins: TwinService,
    private metering: MeteringService,
    private consent: ConsentService,
    private messaging: MessagingService,
    private generations: GenerationService,
    private pilot: PilotService,
  ) {}

  onModuleInit() {
    this.generations.handle(OWN_JOB, (job) => this.run(job.data.id as string));
  }

  // ── views ──────────────────────────────────────────────────────────────

  private async wears(userId: string) {
    return wearsOf(this.prisma, userId);
  }

  view(p: OwnPiece, wears: Audience | null) {
    return {
      id: p.id,
      source: p.source,
      owned: p.owned,
      title: p.title,
      category: p.category,
      colourHex: p.colourHex,
      style: p.style,
      batchId: p.batchId,
      parts: 1 + ((p.under as Part[] | null)?.length ?? 0),
      cutout: this.storage.sign(p.cutoutPath, "look"),
      status: p.status,
      image: p.status === "DELIVERED" && p.outputPath ? this.storage.sign(p.outputPath, "look") : null,
      suits: suitsShopper(AUDIENCE[p.category], wears),
      createdAt: p.createdAt,
    };
  }

  /** The pieces from one photo, what is for sale like the first, and who can make it. */
  async batch(userId: string, batchId: string) {
    const rows = await this.prisma.ownPiece.findMany({ where: { userId, batchId }, orderBy: { createdAt: "asc" } });
    if (!rows.length) throw new NotFoundException();
    const wears = await this.wears(userId);
    const lead = rows.find((r) => r.print.length) ?? rows[0];
    const [similar, tailors] = await Promise.all([lead.print.length ? this.similar(userId, lead) : [], this.tailors()]);
    return { batchId, source: rows[0].source, pieces: rows.map((r) => this.view(r, wears)), similar, tailors };
  }

  async get(userId: string, id: string) {
    const p = await this.prisma.ownPiece.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException();
    return this.view(p, await this.wears(userId));
  }

  async list(userId: string, owned?: boolean) {
    const rows = await this.prisma.ownPiece.findMany({ where: { userId, ...(owned === undefined ? {} : { owned }) }, orderBy: { createdAt: "desc" }, take: 200 });
    const wears = await this.wears(userId);
    return rows.map((r) => this.view(r, wears));
  }

  async edit(userId: string, id: string, body: unknown) {
    const data = parse(Edit, body);
    const p = await this.prisma.ownPiece.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException();
    const changed = data.category && data.category !== p.category;
    const next = await this.prisma.ownPiece.update({
      where: { id },
      // A new kind of garment renders differently: the old look goes.
      data: { ...data, ...(changed ? { status: null, outputPath: null, guard: Prisma.DbNull } : {}) },
    });
    return this.view(next, await this.wears(userId));
  }

  async remove(userId: string, id: string) {
    const p = await this.prisma.ownPiece.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException();
    await this.prisma.ownPiece.delete({ where: { id } });
    for (const path of [p.cutoutPath, p.outputPath, ...((p.under as Part[] | null) ?? []).map((u) => u.cutoutPath)]) if (path) await this.storage.remove(path).catch(() => undefined);
    return { deleted: true };
  }

  // ── catalogue and tailors ──────────────────────────────────────────────

  /** Pieces for sale that look like a print, for this shopper's audience, one per product. */
  /**
   * What is for sale like a piece: the closest pictures (pgvector), then ranked by what a shopper means by "like it":
   * the picture, the same kind of garment (a dress for a dress) and a close colour. The match shown is that score.
   */
  private async similar(userId: string, piece: { print: number[]; category: string; colourHex: string }) {
    const rows = await this.prisma.$queryRawUnsafe<{ variantId: string; productId: string; title: string; priceRwf: number; handle: string; maker: string; cutoutPath: string; category: string; colourHex: string; sim: number }[]>(
      `SELECT * FROM (
         SELECT DISTINCT ON (p.id) v.id AS "variantId", p.id AS "productId", p.title, p."priceRwf", pg.handle, pg.name AS maker, v."cutoutPath", p.category, v."colourHex", 1 - (v.embedding <=> $1::vector) AS sim
           FROM "Variant" v JOIN "Product" p ON p.id = v."productId" JOIN "Page" pg ON pg.id = p."pageId"
          WHERE v.embedding IS NOT NULL AND v."cutoutPath" IS NOT NULL AND p.status = 'PUBLISHED' AND pg.status = 'PUBLISHED'
            AND (v.stock > 0 OR p."madeToOrder") AND p.audience::text = ANY($2)
          ORDER BY p.id, v.embedding <=> $1::vector) best
        ORDER BY sim DESC LIMIT 40`,
      `[${piece.print.join(",")}]`,
      audiencesFor(await this.wears(userId)),
    );
    const kind = slotOf(slotCategory(piece.category === "set" ? "top" : piece.category));
    const score = (r: (typeof rows)[number]) =>
      0.6 * Math.max(0, Number(r.sim)) + 0.25 * (slotOf(slotCategory(r.category)) === kind ? 1 : 0) + 0.15 * closeness(piece.colourHex, r.colourHex);
    return rows
      .map((r) => ({ r, s: score(r) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 8)
      .map(({ r, s }) => ({ productId: r.productId, variantId: r.variantId, title: r.title, priceRwf: r.priceRwf, handle: r.handle, maker: r.maker, cutout: this.storage.publicUrl(r.cutoutPath), match: Math.round(s * 100) }));
  }

  /** Tailors taking custom work, cheapest first. */
  async tailors() {
    const rows = await this.prisma.tailorService.findMany({ where: { active: true }, orderBy: { startingPriceRwf: "asc" }, take: 20 });
    const pages = await this.prisma.page.findMany({ where: { id: { in: rows.map((r) => r.pageId) }, status: "PUBLISHED", memberType: "TAILOR" }, select: { id: true, name: true, handle: true } });
    return rows.flatMap((r) => {
      const p = pages.find((x) => x.id === r.pageId);
      return p ? [{ pageId: p.id, name: p.name, handle: p.handle, serviceId: r.id, service: r.title, fromRwf: r.startingPriceRwf, days: r.leadTimeDays }] : [];
    });
  }

  // ── making pieces ──────────────────────────────────────────────────────

  private async store(userId: string, png: Buffer) {
    return this.storage.put(`private/own/${userId}/${randomBytes(8).toString("hex")}.png`, png);
  }

  /** The first piece of a batch the shopper can wear, looked at on their twin straight away. */
  private async start(userId: string, rows: OwnPiece[]) {
    const wears = await this.wears(userId);
    const first = rows.find((r) => suitsShopper(AUDIENCE[r.category], wears));
    if (first) await this.render(userId, first.id).catch((e: Error) => this.log.warn(`first look of ${first.batchId}: ${e.message}`));
  }

  /** Snap anything (and WhatsApp): the clothes in a photo become pieces; the whole outfit is one more. */
  async snap(userId: string, photo: Buffer, source: "SNAP" | "WHATSAPP" = "SNAP", look = true) {
    await this.pilot.assertShopper(userId);
    const r = await this.ai.post<{ person: boolean; pieces: AiPiece[] }>("/v1/garment/extract", { image_b64: photo.toString("base64") });
    if (!r.pieces.length) throw new BadRequestException("No clothes found in this photo. Try one where the outfit fills more of the picture.");
    const batchId = randomBytes(9).toString("base64url");
    const made: OwnPiece[] = [];
    for (const p of r.pieces) {
      made.push(await this.prisma.ownPiece.create({
        data: { userId, source, title: NAME[p.category] ?? "Piece", category: p.category, colourHex: p.colour, cutoutPath: await this.store(userId, Buffer.from(p.cutout_b64, "base64")), batchId, print: p.embedding },
      }));
    }
    const top = made.find((m) => m.category === "top");
    const skirt = made.find((m) => m.category === "skirt");
    if (top && skirt) {
      // Worn together in the photo: the outfit as one look (skirt first) is offered, but the top opens. A skirt cut
      // from a photo is often too plain a shape for the try-on model to read as a skirt; a top reads well.
      made.push(await this.prisma.ownPiece.create({
        data: { userId, source, title: NAME.set, category: "set", colourHex: top.colourHex, cutoutPath: top.cutoutPath, under: [{ category: "skirt", cutoutPath: skirt.cutoutPath }], batchId, print: top.print },
      }));
    }
    if (look) await this.start(userId, made); // the try-on studio asks who wears it first
    return this.batch(userId, batchId);
  }

  /** Fabric to outfit: the fabric on each style cut for this shopper, all of them looked at on the twin. */
  async fabric(userId: string, photo: Buffer, source: "FABRIC" | "FAMILY" = "FABRIC") {
    await this.pilot.assertShopper(userId);
    const wears = await this.wears(userId);
    const styles = STYLES.filter((s) => suitsShopper(s.audience, wears));
    const [{ dominant_colours }, fabricPath] = await Promise.all([
      this.ai.post<{ embedding: number[]; dominant_colours: string[] }>("/v1/embed/image", { image_b64: photo.toString("base64") }),
      this.store(userId, photo),
    ]);
    const batchId = randomBytes(9).toString("base64url");
    const made: OwnPiece[] = [];
    for (const s of styles) {
      const parts: Part[] = [];
      for (const part of s.parts) {
        const v = await this.prisma.variant.findFirst({ where: { colourName: part.colour, cutoutPath: { not: null }, product: { title: part.title } }, select: { cutoutPath: true } });
        if (!v?.cutoutPath) throw new Error(`Fabric style ${s.key}: template ${part.title} (${part.colour}) is missing`);
        const { image_b64 } = await this.ai.post<{ image_b64: string }>("/v1/fabric/drape", { fabric_b64: photo.toString("base64"), shape_b64: (await this.storage.read(v.cutoutPath)).toString("base64") });
        parts.push({ category: part.category, cutoutPath: await this.store(userId, Buffer.from(image_b64, "base64")) });
      }
      const main = parts[parts.length - 1];
      made.push(await this.prisma.ownPiece.create({
        data: {
          userId, source, title: s.label, category: parts.length > 1 ? "set" : main.category, colourHex: dominant_colours[0] ?? "#808080",
          cutoutPath: main.cutoutPath, under: parts.length > 1 ? parts.slice(0, -1) : undefined, style: s.key, fabricPath, batchId,
        },
      }));
    }
    // Every style on the twin, one after the other on the queue: the point is to compare them.
    for (const m of made) await this.render(userId, m.id).catch((e: Error) => this.log.warn(`fabric look ${m.id}: ${e.message}`));
    return this.batch(userId, batchId);
  }

  /** Closet in a minute: each garment in one photo becomes a piece of their closet. Nothing is rendered. */
  async closet(userId: string, photo: Buffer) {
    const r = await this.ai.post<{ pieces: AiPiece[] }>("/v1/garment/pieces", { image_b64: photo.toString("base64") });
    if (!r.pieces.length) throw new BadRequestException("No clothes found. Lay them apart on a plain bed or floor, and take the photo from above.");
    const batchId = randomBytes(9).toString("base64url");
    for (const p of r.pieces) {
      await this.prisma.ownPiece.create({
        data: { userId, source: "CLOSET", owned: true, title: NAME[p.category] ?? "Piece", category: p.category, colourHex: p.colour, cutoutPath: await this.store(userId, Buffer.from(p.cutout_b64, "base64")), batchId, print: p.embedding },
      });
    }
    return this.batch(userId, batchId);
  }

  /** What a shop piece goes with in their closet: a top with their skirts, a skirt with their tops, in colours that agree. */
  async goesWith(userId: string, productId: string, variantId?: string) {
    const product = await this.prisma.product.findUnique({ where: { id: productId }, include: { variants: true } });
    if (!product) throw new NotFoundException();
    const v = product.variants.find((x) => x.id === variantId) ?? product.variants[0];
    const slot = slotOf(slotCategory(product.category));
    if (!slot || slot === "FULL" || !v) return { count: 0, items: [] };
    const want = slot === "TOP" ? "BOTTOM" : "TOP";
    const owned = await this.prisma.ownPiece.findMany({ where: { userId, owned: true }, orderBy: { createdAt: "desc" }, take: 200 });
    const items = owned
      .filter((o) => slotOf(slotCategory(o.category)) === want && harmony(v.colourHex, o.colourHex).ok)
      .map((o) => ({ id: o.id, title: o.title, colourHex: o.colourHex, cutout: this.storage.sign(o.cutoutPath, "look") }));
    return { count: items.length, items: items.slice(0, 6) };
  }

  // ── looks ──────────────────────────────────────────────────────────────

  private async twinKey(userId: string) {
    const twin = await this.twins.current(userId);
    return { twin, key: twin ? `${twin.id}:v${twin.version}` : `persona-2:v${this.twins.personaVersion()}` };
  }

  /** Put a piece on the shopper's twin (or show the look already made on this twin). */
  async render(userId: string, id: string) {
    const p = await this.prisma.ownPiece.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException();
    const wears = await this.wears(userId);
    if (!suitsShopper(AUDIENCE[p.category], wears)) throw new BadRequestException({ message: "This is cut for women. Change who you dress as in your profile to try it.", code: "AUDIENCE" });
    const { twin, key } = await this.twinKey(userId);
    if (twin && !(await this.consent.has(userId, "TRYON_GENERATION"))) {
      throw new ForbiddenException({ message: "You paused looks on your twin. Turn them back on in the Trust centre.", code: "CONSENT_WITHDRAWN", purpose: "TRYON_GENERATION" });
    }
    if (p.twinKey === key && p.status && !["FAILED", "WITHHELD"].includes(p.status)) return this.view(p, wears);
    await this.metering.assertBudgetOpen();
    await this.metering.assertDailyCap(userId);
    const next = await this.prisma.ownPiece.update({ where: { id }, data: { status: "QUEUED", twinKey: key, outputPath: null } });
    await this.generations.enqueue(OWN_JOB, { id }, `own-${id}-${Date.now()}`);
    return this.view(next, wears);
  }

  /** The queue job: the parts on the twin in turn, under the same guard as catalogue looks. */
  private async run(id: string) {
    const claimed = await this.prisma.ownPiece.updateMany({ where: { id, status: "QUEUED" }, data: { status: "GENERATING" } });
    if (!claimed.count) return;
    const p = await this.prisma.ownPiece.findUniqueOrThrow({ where: { id } });
    const started = Date.now();
    try {
      let image = (await this.twins.renderSource(p.userId, 2)).image;
      let result: TryOnResult | null = null;
      const region = await inferenceRegion(this.prisma, p.userId, null);
      const parts = [...((p.under as Part[] | null) ?? []), { category: p.category === "set" ? "top" : p.category, cutoutPath: p.cutoutPath }];
      for (const [i, part] of parts.entries()) {
        result = await this.ai.post<TryOnResult>("/v1/tryon", {
          twin_b64: image.toString("base64"),
          garment_b64: (await this.storage.read(part.cutoutPath)).toString("base64"),
          garment_category: part.category,
          tier: "PREVIEW",
          request_id: `own:${id}:${i}`,
          region,
        });
        if (result.status !== "DELIVERED" || !result.image_b64) {
          await this.prisma.ownPiece.update({ where: { id }, data: { status: "WITHHELD", guard: result.guard, latencyMs: Date.now() - started } });
          generations.inc({ status: "WITHHELD", model: result.model_version });
          return this.after(p.id);
        }
        image = Buffer.from(result.image_b64, "base64");
      }
      const outputPath = await this.storage.put(`private/own/${p.userId}/${id}-look.png`, image);
      const model = await this.generations.model("PREVIEW");
      const cost = model.costRwf * parts.length;
      await this.metering.record("TRYON", await this.metering.resolveSource(p.userId, ""), cost, p.userId, null, id);
      await this.prisma.ownPiece.update({
        where: { id },
        data: {
          status: "DELIVERED",
          outputPath,
          guard: result!.guard,
          c2pa: result!.c2pa ? { sha256: result!.c2pa.sha256, signature: result!.c2pa.signature, manifest: result!.c2pa.manifest as object } : undefined,
          latencyMs: Date.now() - started,
          deliveredAt: new Date(),
        },
      });
      generations.inc({ status: "DELIVERED", model: result!.model_version });
      aiSpend.inc({ kind: "TRYON" }, cost);
    } catch (e) {
      await this.prisma.ownPiece.update({ where: { id }, data: { status: "FAILED", guard: { error: (e as Error).message } } });
    }
    return this.after(p.id);
  }

  /** A look asked for on WhatsApp goes back there when it is ready. */
  private async after(id: string) {
    const p = await this.prisma.ownPiece.findUniqueOrThrow({ where: { id }, include: { user: { select: { phone: true } } } });
    if (p.source !== "WHATSAPP" || !p.user.phone) return;
    const page = `${config.webUrl}/own/${p.batchId}`;
    if (p.status === "DELIVERED" && p.outputPath) {
      const picture = `${config.webUrl}${this.storage.sign(p.outputPath, "look")}`; // the web serves /api
      await this.messaging.send("WHATSAPP", p.user.phone, "own_look", [`Here you are in it.`, `[image] ${picture}`, `Buy one like it: ${page}#similar`, `Ask a tailor: ${page}#tailor`, `Open in Nyambika: ${page}`].join("\n"), p.id);
    } else {
      await this.messaging.send("WHATSAPP", p.user.phone, "own_look_failed", `That one didn't come out well enough to show. Try a photo where the clothes are clear and well lit: ${page}`, p.id);
    }
  }

  async see(productId: string) {
    const p = await this.prisma.product.findFirst({ where: { id: productId, status: "PUBLISHED", tryOn: { not: "OFF" }, page: { status: "PUBLISHED" } }, select: { page: { select: { handle: true } } } });
    if (!p) throw new NotFoundException();
    return { handle: p.page.handle };
  }

  async exportFor(userId: string) {
    return this.prisma.ownPiece.findMany({ where: { userId }, select: { id: true, source: true, title: true, category: true, colourHex: true, owned: true, createdAt: true } });
  }
}

const PHOTO = { limits: { fileSize: 10 * 1024 * 1024 } };
const image = (file?: Express.Multer.File) => {
  if (!file || !/^image\//.test(file.mimetype)) throw new BadRequestException("Attach a photo");
  return file.buffer;
};

@Controller("own")
export class OwnController {
  constructor(private own: OwnService) {}

  @Post("snap")
  @UseInterceptors(FileInterceptor("file", PHOTO))
  snap(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.own.snap(user.id, image(file));
  }

  @Post("fabric")
  @UseInterceptors(FileInterceptor("file", PHOTO))
  fabric(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.own.fabric(user.id, image(file));
  }

  @Post("closet")
  @UseInterceptors(FileInterceptor("file", PHOTO))
  closet(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.own.closet(user.id, image(file));
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.own.list(user.id);
  }

  @Get("closet")
  mine(@CurrentUser() user: AuthUser) {
    return this.own.list(user.id, true);
  }

  @Get("tailors")
  tailors() {
    return this.own.tailors();
  }

  @Get("goes-with/:productId")
  goesWith(@CurrentUser() user: AuthUser, @Param("productId") productId: string, @Query("variantId") variantId?: string) {
    return this.own.goesWith(user.id, productId, variantId);
  }

  /** The makers' "See it on you" link (web /t/:id): where a published piece lives. */
  @Public()
  @Get("see/:productId")
  async see(@Param("productId") productId: string) {
    return this.own.see(productId);
  }

  @Get("batch/:batchId")
  batch(@CurrentUser() user: AuthUser, @Param("batchId") batchId: string) {
    return this.own.batch(user.id, batchId);
  }

  @Get(":id")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.own.get(user.id, id);
  }

  @Post(":id/render")
  render(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.own.render(user.id, id);
  }

  @Patch(":id")
  edit(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.own.edit(user.id, id, body);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.own.remove(user.id, id);
  }
}
