import "multer";
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Logger, Module, NotFoundException, OnModuleInit, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Fitting, FittingPerson } from "@prisma/client";
import { suitsShopper, type Audience } from "@nyambika/contracts";
import type { Response } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AiClient } from "../../common/ai.client";
import { audiencesFor, wearsOf } from "../../common/audience";
import { AuthUser, CurrentUser, Public } from "../../common/auth";
import { ConsentService } from "../../common/consent.service";
import { MeteringService } from "../../common/metering.service";
import { aiSpend, generations } from "../../common/metrics";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { parse } from "../../common/zod";
import { config } from "../../config";
import { brandPicture } from "../looks/brand-picture";
import { GenerationService } from "../looks/generation.service";
import { inferenceRegion } from "../looks/inference-region";
import { LooksModule } from "../looks/looks.module";
import { OwnService } from "../own/own.module";
import { OwnModule } from "../own/own.wiring";
import { PilotService } from "../pilot/pilot.service";
import { withoutOutline } from "../twin/outline";
import { TwinModule, TwinService } from "../twin/twin.module";
import { busy, garmentKey, personKeyOf, reusable, sourceOf, type Part } from "./fitting-rules";

/**
 * The try-on studio: try-on as a service of its own, not a step on the way to buying. Any garment (a photo, a piece
 * of the closet, a piece from the shop) on MyTwin or on a photo of a person. It reuses what the rest of the app has:
 * garments are read by "Snap anything" (own), people are prepared as twins are (twin), pictures are made on the same
 * queue, by the same try-on and guard, under the same daily cap, and leave with the same logo strip.
 *
 * A person photo is encrypted like a twin. Unless the shopper asks to keep it, it is removed when its try-on is done.
 */
export const FITTING_JOB = "fitting";

interface TryOnResult {
  status: "DELIVERED" | "WITHHELD";
  image_b64: string | null;
  guard: { passed: boolean; reasons: string[] };
  c2pa: { manifest: Record<string, unknown>; signature: string; sha256: string } | null;
  model_version: string;
}

/** Who a garment class from a photo is cut for (as in own): dresses and skirts for women, the rest for anyone. */
const AUDIENCE: Record<string, Audience> = { dress: "WOMEN", skirt: "WOMEN", set: "WOMEN" };
/** An upload nobody tried on is removed after this long. */
const ABANDONED_MS = 60 * 60_000;

const Make = z.object({
  who: z.enum(["TWIN", "PHOTO"]),
  personId: z.string().optional(),
  ownPieceId: z.string().optional(),
  variantId: z.string().optional(),
}).refine((b) => Boolean(b.ownPieceId) !== Boolean(b.variantId), "Choose one garment").refine((b) => b.who === "TWIN" || Boolean(b.personId), "Add the person's photo");

@Injectable()
export class FittingService implements OnModuleInit {
  private log = new Logger("Fitting");

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private ai: AiClient,
    private twins: TwinService,
    private own: OwnService,
    private metering: MeteringService,
    private consent: ConsentService,
    private generations: GenerationService,
    private pilot: PilotService,
  ) {}

  onModuleInit() {
    this.generations.handle(FITTING_JOB, (job) => this.run(job.data.id as string));
  }

  // ── people ─────────────────────────────────────────────────────────────

  private personPaths(p: { userId: string; id: string }) {
    return { enc: `private/tryon-people/${p.userId}/${p.id}.enc`, preview: `private/tryon-people/${p.userId}/${p.id}.png` };
  }

  private personView(p: FittingPerson) {
    return { id: p.id, kept: p.kept, preview: this.storage.sign(this.personPaths(p).preview, "twin"), createdAt: p.createdAt };
  }

  /** A person photo: prepared and checked as a twin is, encrypted, and kept only when asked. */
  async addPerson(userId: string, photo: Buffer, keep: boolean) {
    await this.pilot.assertShopper(userId);
    const { image, check } = await this.twins.prepare(photo);
    if (!check.ok) {
      const failed = Object.values(check.checks).filter((c) => !c.pass).map((c) => c.note);
      throw new BadRequestException({ message: failed[0] ?? "Use a photo of one person, standing, head to feet.", checks: check.checks, failed });
    }
    await this.sweep(userId);
    if (keep) for (const old of await this.prisma.fittingPerson.findMany({ where: { userId, kept: true } })) await this.dropPerson(old);
    const id = randomBytes(12).toString("hex");
    const paths = this.personPaths({ userId, id });
    const { iv, authTag } = await this.storage.putEncrypted(paths.enc, image);
    await this.storage.put(paths.preview, await withoutOutline(image));
    return this.personView(await this.prisma.fittingPerson.create({ data: { id, userId, encPath: paths.enc, iv, authTag, kept: keep, consentAt: new Date() } }));
  }

  async keepPerson(userId: string, id: string, kept: boolean) {
    const p = await this.prisma.fittingPerson.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException();
    if (kept) for (const old of await this.prisma.fittingPerson.findMany({ where: { userId, kept: true, id: { not: id } } })) await this.dropPerson(old);
    const next = await this.prisma.fittingPerson.update({ where: { id }, data: { kept } });
    if (!kept) await this.release(id);
    return { kept: next.kept };
  }

  async removePerson(userId: string, id: string) {
    const p = await this.prisma.fittingPerson.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException();
    await this.dropPerson(p);
    return { deleted: true };
  }

  /** The photo, its preview and the "before" pictures made from it. The looks stay: they are the shopper's. */
  private async dropPerson(p: FittingPerson) {
    const paths = this.personPaths(p);
    const made = await this.prisma.fitting.findMany({ where: { personId: p.id, beforePath: { not: null } }, select: { id: true, beforePath: true } });
    for (const f of made) await this.storage.remove(f.beforePath!).catch(() => undefined);
    await this.prisma.fitting.updateMany({ where: { personId: p.id }, data: { beforePath: null } });
    await this.prisma.fittingPerson.delete({ where: { id: p.id } }).catch(() => undefined);
    for (const path of [paths.enc, paths.preview]) await this.storage.remove(path).catch(() => undefined);
  }

  /** A photo not kept goes as soon as nothing is being made on it. */
  private async release(personId: string | null) {
    if (!personId) return;
    const p = await this.prisma.fittingPerson.findUnique({ where: { id: personId } });
    if (!p || p.kept) return;
    if (await this.prisma.fitting.count({ where: { personId, status: { in: [...busy] } } })) return;
    if (!(await this.prisma.fitting.count({ where: { personId } })) && Date.now() - p.createdAt.getTime() < ABANDONED_MS) return; // uploaded, not tried yet
    await this.dropPerson(p);
  }

  private async sweep(userId: string) {
    const stale = await this.prisma.fittingPerson.findMany({ where: { userId, kept: false, createdAt: { lt: new Date(Date.now() - ABANDONED_MS) } } });
    for (const p of stale) await this.release(p.id);
  }

  // ── what the page opens with ───────────────────────────────────────────

  private async twinKey(userId: string) {
    const twin = await this.twins.current(userId);
    return { twin, key: personKeyOf(twin, this.twins.personaVersion()) };
  }

  async studio(userId: string) {
    await this.sweep(userId);
    const [{ twin }, src, kept, used, cap, wears] = await Promise.all([
      this.twinKey(userId),
      this.twins.renderSource(userId, 2),
      this.prisma.fittingPerson.findFirst({ where: { userId, kept: true }, orderBy: { createdAt: "desc" } }),
      this.metering.generationsToday(userId),
      this.metering.dailyCap(),
      wearsOf(this.prisma, userId),
    ]);
    const preview = `private/twin-previews/${userId}.png`;
    await this.storage.put(preview, await withoutOutline(src.image));
    return {
      left: Math.max(0, cap - used),
      cap,
      wears,
      twin: { own: Boolean(twin), size: twin?.size ?? null, preview: this.storage.sign(preview, "twin") },
      person: kept ? this.personView(kept) : null,
    };
  }

  // ── garments ───────────────────────────────────────────────────────────

  /** A garment photo, read by "Snap anything". No look is started: the studio asks who wears it first. */
  async addGarment(userId: string, photo: Buffer) {
    const batch = await this.own.snap(userId, photo, "SNAP", false);
    return { batchId: batch.batchId, pieces: batch.pieces };
  }

  /** Pieces for sale that can be tried on: for the shopper's own audience on the twin, for anyone on a photo. */
  async shop(userId: string, who: "TWIN" | "PHOTO", q?: string) {
    const audiences = who === "TWIN" ? audiencesFor(await wearsOf(this.prisma, userId)) : (["WOMEN", "MEN", "UNISEX"] as Audience[]);
    const rows = await this.prisma.product.findMany({
      where: {
        status: "PUBLISHED", tryOn: { not: "OFF" }, page: { status: "PUBLISHED" }, audience: { in: audiences },
        variants: { some: { cutoutPath: { not: null } } },
        ...(q?.trim() ? { title: { contains: q.trim(), mode: "insensitive" as const } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 36,
      select: { id: true, title: true, priceRwf: true, category: true, page: { select: { name: true, handle: true } }, variants: { where: { cutoutPath: { not: null } }, take: 1, select: { id: true, cutoutPath: true, colourHex: true } } },
    });
    return rows.flatMap((p) => {
      const v = p.variants[0];
      return v ? [{ variantId: v.id, productId: p.id, title: p.title, priceRwf: p.priceRwf, category: p.category, colourHex: v.colourHex, maker: p.page.name, handle: p.page.handle, cutout: this.storage.publicUrl(v.cutoutPath) }] : [];
    });
  }

  // ── try-ons ────────────────────────────────────────────────────────────

  private shareUrl = (token: string) => `${config.webUrl}/tryon/s/${token}`;

  private async views(rows: Fitting[]) {
    const ids = [...new Set(rows.flatMap((r) => (r.productId ? [r.productId] : [])))];
    const pieces = [...new Set(rows.flatMap((r) => (r.ownPieceId ? [r.ownPieceId] : [])))];
    const [products, own] = await Promise.all([
      ids.length ? this.prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, priceRwf: true, tryOn: true, status: true, page: { select: { handle: true, name: true } } } }) : [],
      pieces.length ? this.prisma.ownPiece.findMany({ where: { id: { in: pieces } }, select: { id: true, batchId: true } }) : [],
    ]);
    return rows.map((r) => {
      const product = products.find((p) => p.id === r.productId);
      const image = r.status === "DELIVERED" && r.outputPath ? this.storage.sign(r.outputPath, "look") : null;
      return {
        id: r.id,
        who: r.who,
        source: r.source,
        title: r.title,
        category: r.category,
        colourHex: r.colourHex,
        status: r.status,
        image,
        thumb: image && `${image}&size=thumb`,
        before: r.beforePath ? this.storage.sign(r.beforePath, "twin") : null,
        saved: Boolean(r.savedAt),
        canShare: !product || product.tryOn === "PUBLIC",
        share: r.shareToken ? this.shareUrl(r.shareToken) : null,
        ownPieceId: r.ownPieceId,
        variantId: r.variantId,
        sewBatch: own.find((o) => o.id === r.ownPieceId)?.batchId ?? null,
        product: product && product.status === "PUBLISHED" ? { id: product.id, handle: product.page.handle, maker: product.page.name, priceRwf: product.priceRwf } : null,
        createdAt: r.createdAt,
      };
    });
  }

  async list(userId: string) {
    return this.views(await this.prisma.fitting.findMany({ where: { userId, status: { not: "FAILED" } }, orderBy: { createdAt: "desc" }, take: 120 }));
  }

  private async mine(userId: string, id: string) {
    const f = await this.prisma.fitting.findFirst({ where: { id, userId } });
    if (!f) throw new NotFoundException();
    return f;
  }

  async get(userId: string, id: string) {
    return (await this.views([await this.mine(userId, id)]))[0];
  }

  /** The garment to try, whoever wears it. */
  private async garment(userId: string, b: { ownPieceId?: string; variantId?: string }) {
    if (b.ownPieceId) {
      const p = await this.prisma.ownPiece.findFirst({ where: { id: b.ownPieceId, userId } });
      if (!p) throw new NotFoundException("This garment is gone");
      return { source: sourceOf(p), title: p.title, category: p.category, colourHex: p.colourHex, audience: AUDIENCE[p.category] ?? ("UNISEX" as Audience), productId: null };
    }
    const v = await this.prisma.variant.findFirst({ where: { id: b.variantId, cutoutPath: { not: null }, product: { status: "PUBLISHED", page: { status: "PUBLISHED" } } }, include: { product: true } });
    if (!v) throw new NotFoundException("This item isn't available");
    if (v.product.tryOn === "OFF") throw new ForbiddenException({ message: "The maker doesn't offer trying this on.", code: "TRYON_OFF" });
    return { source: "SHOP" as const, title: v.product.title, category: v.product.category, colourHex: v.colourHex, audience: v.product.audience, productId: v.productId };
  }

  /** Start a try-on, or hand back the one already made of this garment on this person. */
  async make(userId: string, body: unknown) {
    const b = parse(Make, body);
    await this.pilot.assertShopper(userId);
    const g = await this.garment(userId, b);
    let personKey: string;
    if (b.who === "TWIN") {
      const { twin, key } = await this.twinKey(userId);
      if (twin && !(await this.consent.has(userId, "TRYON_GENERATION"))) {
        throw new ForbiddenException({ message: "You paused looks on your twin. Turn them back on in the Trust centre.", code: "CONSENT_WITHDRAWN", purpose: "TRYON_GENERATION" });
      }
      // The twin is the shopper: what they wear decides. A photo may be of anyone, so nothing is assumed there.
      if (!suitsShopper(g.audience, await wearsOf(this.prisma, userId))) {
        throw new BadRequestException({ message: g.audience === "WOMEN" ? "This piece is cut for women. Try it on a photo instead." : "This piece is cut for men. Try it on a photo instead.", code: "AUDIENCE_MISMATCH", audience: g.audience });
      }
      personKey = key;
    } else {
      if (!(await this.prisma.fittingPerson.count({ where: { id: b.personId, userId } }))) throw new BadRequestException({ message: "Add the person's photo again.", code: "PERSON_GONE" });
      personKey = `photo:${b.personId}`;
    }
    const before = await this.prisma.fitting.findFirst({ where: { userId, personKey, ...garmentKey(b) }, orderBy: { createdAt: "desc" } });
    if (before && reusable(before.status)) return this.get(userId, before.id);
    await this.metering.assertBudgetOpen();
    await this.metering.assertDailyCap(userId);
    const f = await this.prisma.fitting.create({
      data: { userId, who: b.who, personId: b.who === "PHOTO" ? b.personId : null, personKey, source: g.source, ownPieceId: b.ownPieceId, variantId: b.variantId, productId: g.productId, title: g.title, category: g.category, colourHex: g.colourHex },
    });
    await this.generations.enqueue(FITTING_JOB, { id: f.id }, `fitting-${f.id}`);
    return this.get(userId, f.id);
  }

  /** The garment's parts as they are put on, bottom first (a set from one photo is a skirt, then a top). */
  private async parts(f: Fitting): Promise<Part[]> {
    if (f.ownPieceId) {
      const p = await this.prisma.ownPiece.findUnique({ where: { id: f.ownPieceId } });
      if (!p) throw new Error("The garment was removed");
      return [...((p.under as Part[] | null) ?? []), { category: p.category === "set" ? "top" : p.category, cutoutPath: p.cutoutPath }];
    }
    const v = await this.prisma.variant.findUnique({ where: { id: f.variantId ?? "" }, select: { cutoutPath: true } });
    if (!v?.cutoutPath) throw new Error("The garment was removed");
    return [{ category: f.category, cutoutPath: v.cutoutPath }];
  }

  /** The queue job: the garment on the person, under the same guard as every other look. */
  private async run(id: string) {
    const claimed = await this.prisma.fitting.updateMany({ where: { id, status: "QUEUED" }, data: { status: "GENERATING" } });
    if (!claimed.count) return;
    const f = await this.prisma.fitting.findUniqueOrThrow({ where: { id }, include: { person: true } });
    const started = Date.now();
    try {
      let image: Buffer;
      if (f.who === "PHOTO") {
        if (!f.person) throw new Error("The person's photo was removed");
        image = await this.storage.readEncrypted(f.person.encPath, f.person.iv, f.person.authTag);
      } else {
        image = (await this.twins.renderSource(f.userId, 2)).image;
      }
      // "Before" is kept with the look, except for a photo the shopper did not ask to keep.
      const beforePath = f.who === "TWIN" || f.person?.kept ? await this.storage.put(`private/tryon/${f.userId}/${id}-before.png`, await withoutOutline(image)) : null;
      const parts = await this.parts(f);
      const region = await inferenceRegion(this.prisma, f.userId, null);
      let result: TryOnResult | null = null;
      for (const [i, part] of parts.entries()) {
        result = await this.ai.post<TryOnResult>("/v1/tryon", {
          twin_b64: image.toString("base64"),
          garment_b64: (await this.storage.read(part.cutoutPath)).toString("base64"),
          garment_category: part.category,
          tier: "PREVIEW",
          request_id: `fitting:${id}:${i}`,
          region,
        });
        if (result.status !== "DELIVERED" || !result.image_b64) {
          if (beforePath) await this.storage.remove(beforePath).catch(() => undefined);
          await this.prisma.fitting.update({ where: { id }, data: { status: "WITHHELD", guard: result.guard, latencyMs: Date.now() - started } });
          generations.inc({ status: "WITHHELD", model: result.model_version });
          return this.release(f.personId);
        }
        image = Buffer.from(result.image_b64, "base64");
      }
      const outputPath = await this.storage.put(`private/tryon/${f.userId}/${id}.png`, image);
      const cost = (await this.generations.model("PREVIEW")).costRwf * parts.length;
      await this.metering.record("TRYON", await this.metering.resolveSource(f.userId, ""), cost, f.userId, null, id);
      await this.prisma.fitting.update({
        where: { id },
        data: {
          status: "DELIVERED", outputPath, beforePath, guard: result!.guard,
          c2pa: result!.c2pa ? { sha256: result!.c2pa.sha256, signature: result!.c2pa.signature, manifest: result!.c2pa.manifest as object } : undefined,
          latencyMs: Date.now() - started, deliveredAt: new Date(),
        },
      });
      generations.inc({ status: "DELIVERED", model: result!.model_version });
      aiSpend.inc({ kind: "TRYON" }, cost);
    } catch (e) {
      this.log.warn(`fitting ${id}: ${(e as Error).message}`);
      await this.prisma.fitting.update({ where: { id }, data: { status: "FAILED", guard: { error: (e as Error).message } } });
    }
    return this.release(f.personId);
  }

  async save(userId: string, id: string, saved: boolean) {
    await this.mine(userId, id);
    await this.prisma.fitting.update({ where: { id }, data: { savedAt: saved ? new Date() : null } });
    return { saved };
  }

  async remove(userId: string, id: string) {
    const f = await this.mine(userId, id);
    if (busy.includes(f.status as (typeof busy)[number])) throw new BadRequestException("This one is still being made.");
    await this.prisma.fitting.delete({ where: { id } });
    for (const path of [f.outputPath, f.beforePath]) if (path) await this.storage.remove(path).catch(() => undefined);
    return { deleted: true };
  }

  private async finished(userId: string, id: string) {
    const f = await this.mine(userId, id);
    if (f.status !== "DELIVERED" || !f.outputPath) throw new NotFoundException();
    return { f, path: f.outputPath };
  }

  private async makerOf(f: Fitting) {
    const p = f.productId ? await this.prisma.product.findUnique({ where: { id: f.productId }, select: { tryOn: true, page: { select: { name: true } } } }) : null;
    return { name: p?.page.name ?? "", open: !p || p.tryOn === "PUBLIC" };
  }

  async share(userId: string, id: string) {
    const { f } = await this.finished(userId, id);
    if (!(await this.makerOf(f)).open) throw new ForbiddenException({ message: "The maker keeps try-ons of this piece private.", code: "TRYON_PRIVATE" });
    const token = f.shareToken ?? randomBytes(12).toString("base64url");
    if (!f.shareToken) await this.prisma.fitting.update({ where: { id }, data: { shareToken: token } });
    return { url: this.shareUrl(token) };
  }

  async unshare(userId: string, id: string) {
    await this.mine(userId, id);
    await this.prisma.fitting.update({ where: { id }, data: { shareToken: null } });
    return { ok: true };
  }

  async download(userId: string, id: string) {
    const { f, path } = await this.finished(userId, id);
    return { data: await brandPicture(await this.storage.read(path), (await this.makerOf(f)).name), name: `nyambika-${f.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "try-on"}.jpg` };
  }

  /** What a shared link shows. Read each time, so taking it back (or the maker closing try-ons) stops it at once. */
  private async shared(token: string) {
    const f = await this.prisma.fitting.findUnique({ where: { shareToken: token } });
    if (!f?.outputPath || f.status !== "DELIVERED") throw new NotFoundException("This look is no longer shared");
    const maker = await this.makerOf(f);
    if (!maker.open) throw new NotFoundException("This look is no longer shared");
    return { f, maker };
  }

  async publicLook(token: string) {
    const { f, maker } = await this.shared(token);
    return { title: f.title, maker: maker.name || null, image: `/api/tryon/shared/${token}/image` };
  }

  async publicImage(token: string) {
    const { f, maker } = await this.shared(token);
    return brandPicture(await this.storage.read(f.outputPath!), maker.name, 1200);
  }

  /** Deletion: the looks made on the twin; with `all`, those made on photos and the photos themselves too. */
  async deleteFor(userId: string, all: boolean) {
    const rows = await this.prisma.fitting.findMany({ where: { userId, ...(all ? {} : { who: "TWIN" }) }, select: { id: true, outputPath: true, beforePath: true } });
    await this.prisma.fitting.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
    for (const r of rows) for (const path of [r.outputPath, r.beforePath]) if (path) await this.storage.remove(path).catch(() => undefined);
    if (all) for (const p of await this.prisma.fittingPerson.findMany({ where: { userId } })) await this.dropPerson(p);
    return rows.length;
  }

  async exportFor(userId: string) {
    return this.prisma.fitting.findMany({ where: { userId }, select: { id: true, who: true, source: true, title: true, category: true, status: true, savedAt: true, createdAt: true } });
  }
}

const PHOTO = { limits: { fileSize: 10 * 1024 * 1024 } };
const image = (file?: Express.Multer.File) => {
  if (!file || !/^image\/(png|jpe?g|webp)$/.test(file.mimetype)) throw new BadRequestException("Attach a PNG or JPEG photo");
  return file.buffer;
};

@Controller("tryon")
export class FittingController {
  constructor(private fittings: FittingService) {}

  @Get("studio")
  studio(@CurrentUser() user: AuthUser) {
    return this.fittings.studio(user.id);
  }

  @Post("person")
  @UseInterceptors(FileInterceptor("file", PHOTO))
  addPerson(@CurrentUser() user: AuthUser, @Body() body: { consent?: string; keep?: string }, @UploadedFile() file?: Express.Multer.File) {
    if (body.consent !== "true") throw new BadRequestException("Say it's you, or that you have their OK, to use this photo");
    return this.fittings.addPerson(user.id, image(file), body.keep === "true");
  }

  @Patch("person/:id")
  keepPerson(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.fittings.keepPerson(user.id, id, parse(z.object({ kept: z.boolean() }), body).kept);
  }

  @Delete("person/:id")
  removePerson(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.fittings.removePerson(user.id, id);
  }

  @Post("garment")
  @UseInterceptors(FileInterceptor("file", PHOTO))
  addGarment(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.fittings.addGarment(user.id, image(file));
  }

  @Get("shop")
  shop(@CurrentUser() user: AuthUser, @Query("who") who?: string, @Query("q") q?: string) {
    return this.fittings.shop(user.id, who === "PHOTO" ? "PHOTO" : "TWIN", q);
  }

  @Public()
  @Get("shared/:token")
  shared(@Param("token") token: string) {
    return this.fittings.publicLook(token);
  }

  @Public()
  @Get("shared/:token/image")
  async sharedImage(@Param("token") token: string, @Res() res: Response) {
    const data = await this.fittings.publicImage(token);
    res.setHeader("content-type", "image/jpeg");
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-robots-tag", "noindex, noimageindex");
    res.send(data);
  }

  @Get("tries")
  list(@CurrentUser() user: AuthUser) {
    return this.fittings.list(user.id);
  }

  @Post("tries")
  make(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.fittings.make(user.id, body);
  }

  @Get("tries/:id")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.fittings.get(user.id, id);
  }

  @Patch("tries/:id")
  save(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.fittings.save(user.id, id, parse(z.object({ saved: z.boolean() }), body).saved);
  }

  @Delete("tries/:id")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.fittings.remove(user.id, id);
  }

  @Post("tries/:id/share")
  share(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.fittings.share(user.id, id);
  }

  @Delete("tries/:id/share")
  unshare(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.fittings.unshare(user.id, id);
  }

  @Get("tries/:id/download")
  async download(@CurrentUser() user: AuthUser, @Param("id") id: string, @Res() res: Response) {
    const { data, name } = await this.fittings.download(user.id, id);
    res.setHeader("content-type", "image/jpeg");
    res.setHeader("content-disposition", `attachment; filename="${name}"`);
    res.setHeader("cache-control", "private, no-store");
    res.send(data);
  }
}

/** The try-on studio (web /tryon). */
@Module({ imports: [TwinModule, OwnModule, LooksModule], controllers: [FittingController], providers: [FittingService], exports: [FittingService] })
export class FittingModule {}
