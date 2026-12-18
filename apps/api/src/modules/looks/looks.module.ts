import { Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Res } from "@nestjs/common";
import type { Response } from "express";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { AuthUser, CurrentUser, Public } from "../../common/auth";
import { assertSuits, audiencesFor, wearsOf } from "../../common/audience";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { AiClient } from "../../common/ai.client";
import { parse } from "../../common/zod";
import { TwinModule, TwinService } from "../twin/twin.module";
import { PilotService } from "../pilot/pilot.service";
import { GenerationService } from "./generation.service";
import { brandPicture } from "./brand-picture";
import { config } from "../../config";
import { retwinOrder, twinKeyPrefix } from "../intent/retwin";

const lookInclude = {
  generation: true,
  intentSession: { select: { id: true, intent: true } },
} satisfies Prisma.LookInclude;

/** A render still unfinished after this long was lost (a crash, a restart) and is not coming. */
const RENDER_LOST_MS = 20 * 60_000;

type LookRow = Prisma.LookGetPayload<{ include: typeof lookInclude }>;

@Injectable()
export class LooksService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private generations: GenerationService,
    private twins: TwinService,
    private ai: AiClient,
  ) {}

  /**
   * Where the body is in a look's picture (fractions of it), for the Fit X-ray overlay. The try-on check records it;
   * looks made before that are measured once here and kept with the check.
   */
  async body(id: string, userId: string) {
    const look = await this.prisma.look.findFirst({ where: { id, userId }, include: { generation: true } });
    const g = look?.generation;
    if (!g || g.status !== "DELIVERED" || !g.outputPath) throw new NotFoundException();
    const guard = (g.guard ?? {}) as { placement?: { body?: Record<string, number> } } & Record<string, unknown>;
    if (guard.placement?.body) return { body: guard.placement.body };
    const image = await this.storage.read(g.outputPath);
    const { body } = await this.ai.post<{ body: Record<string, number> | null }>("/v1/person/landmarks", { image_b64: image.toString("base64") });
    if (body) await this.prisma.generation.update({ where: { id: g.id }, data: { guard: { ...guard, placement: { ...(guard.placement ?? {}), body } } as Prisma.InputJsonValue } });
    return { body };
  }

  async create(userId: string, intentSessionId: string, productId: string, variantId: string, rank: number, score = 0) {
    return this.prisma.look.create({ data: { userId, intentSessionId, productId, variantId, rank, score } });
  }

  /** Make sure a look has a generation (progressive: called only for looks the shopper is about to see). */
  async render(lookId: string, tier: "PREVIEW" | "HD" = "PREVIEW") {
    const look = await this.prisma.look.findUniqueOrThrow({ where: { id: lookId } });
    const gen = await this.generations.ensure(look.userId, look.variantId, tier);
    if (tier === "PREVIEW" || gen.status === "DELIVERED") {
      await this.prisma.look.update({ where: { id: lookId }, data: { generationId: gen.id } });
    }
    return gen;
  }

  /**
   * Twin follow-through: re-render the session's looks near `index` that were drawn on a model (or an older
   * twin) on the current twin. Cached renders come back at once (`ensure` keys by twin); new ones respect the
   * daily cap, budget and consent. The first look's error is thrown (the client shows the limit card); a later
   * neighbour's error just stops the batch.
   */
  async retwin(userId: string, sessionId: string, index: number) {
    const prefix = twinKeyPrefix(await this.twins.current(userId));
    if (!prefix) return { queued: 0, lookIds: [] as string[] };
    const looks = await this.prisma.look.findMany({
      where: { intentSessionId: sessionId, userId },
      include: { generation: { select: { cacheKey: true } } },
      orderBy: { rank: "asc" },
    });
    if (!looks.length) throw new NotFoundException();
    const order = retwinOrder(
      looks.map((l, i) => ({ id: l.id, index: i, rendered: Boolean(l.generationId), onCurrentTwin: Boolean(l.generation?.cacheKey.startsWith(prefix)) })),
      index,
    );
    const lookIds: string[] = [];
    for (const id of order) {
      try {
        await this.render(id);
        lookIds.push(id);
      } catch (e) {
        if (!lookIds.length) throw e;
        break;
      }
    }
    return { queued: lookIds.length, lookIds };
  }

  async views(rows: LookRow[]) {
    const productIds = [...new Set(rows.map((r) => r.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      include: { page: true, variants: true, makers: { include: { coopMember: true } } },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    // A look is "on your twin" when its render used the current twin key, not merely because a twin exists now
    // (navigation pass: looks rendered on a model before the twin was made used to claim "on your twin").
    const prefix = rows.length ? twinKeyPrefix(await this.twins.current(rows[0].userId)) : null;
    return rows.map((l) => {
      const p = byId.get(l.productId)!;
      const v = p.variants.find((x) => x.id === l.variantId) ?? p.variants[0];
      const g = l.generation;
      const guard = (g?.guard ?? null) as { passed?: boolean; error?: string } | null;
      return {
        id: l.id,
        rank: l.rank,
        saved: Boolean(l.savedAt),
        status: g?.status ?? "PENDING",
        image: g?.status === "DELIVERED" && g.outputPath ? this.storage.sign(g.outputPath, "look") : null,
        onTwin: Boolean(prefix && g?.cacheKey.startsWith(prefix)),
        tier: g?.tier ?? "PREVIEW",
        c2pa: g?.c2pa ? { signed: true, sha256: (g.c2pa as { sha256: string }).sha256.slice(0, 16), model: g.modelVersion } : null,
        guardPassed: guard?.passed ?? null,
        // Failed because no try-on machine answered (switched off, restarting): not the garment, so say so.
        offline: g?.status === "FAILED" && /No inference backend|ECONNREFUSED|fetch failed| 50[234] /.test(guard?.error ?? ""),
        latencyMs: g?.latencyMs ?? null,
        intentSessionId: l.intentSessionId,
        product: {
          id: p.id,
          title: p.title,
          priceRwf: p.priceRwf,
          madeToOrder: p.madeToOrder,
          leadTimeDays: p.leadTimeDays,
          category: p.category,
          audience: p.audience,
          fabric: p.fabric,
          tryOn: p.tryOn,
        },
        variant: { id: v.id, colourName: v.colourName, colourHex: v.colourHex, sizes: v.sizes, inStock: v.stock > 0 || p.madeToOrder },
        variants: p.variants.filter((x) => x.cutoutPath).map((x) => ({ id: x.id, colourName: x.colourName, colourHex: x.colourHex })),
        maker: {
          pageId: p.page.id,
          name: p.page.name,
          handle: p.page.handle,
          memberType: p.page.memberType,
          verified: p.page.verified,
          sector: p.page.sector,
          whatsapp: p.page.whatsapp,
          madeBy: p.makers.filter((m) => m.coopMember.attributionConsent).map((m) => m.coopMember.name),
        },
      };
    });
  }

  async view(lookId: string, userId: string) {
    const row = await this.prisma.look.findFirst({ where: { id: lookId, userId }, include: lookInclude });
    if (!row) throw new NotFoundException("Look not found");
    return (await this.views([row]))[0];
  }

  /**
   * Everything tried on the current twin, newest first, one per garment colour: finished looks, and those still being
   * made. A look belongs to the photo it was made on, so a new photo starts a new list. Looks from the old compositor
   * are left out once a generative model is active.
   */
  async tried(userId: string) {
    const prefix = twinKeyPrefix(await this.twins.current(userId));
    if (!prefix) return [];
    const pasted = { modelVersion: { startsWith: "local-compositor" } };
    const rows = await this.prisma.look.findMany({
      where: {
        userId,
        generation: {
          cacheKey: { startsWith: prefix },
          NOT: [{ cacheKey: { contains: "|morph:" } }, ...((await this.generations.model("PREVIEW")).id.startsWith("local-compositor") ? [] : [pasted])],
          OR: [{ status: "DELIVERED" }, { status: { in: ["QUEUED", "GENERATING", "GUARDING"] }, createdAt: { gt: new Date(Date.now() - RENDER_LOST_MS) } }],
        },
      },
      include: lookInclude,
      orderBy: { createdAt: "desc" },
      distinct: ["variantId"],
      take: 200,
    });
    const suits = audiencesFor(await wearsOf(this.prisma, userId)) as string[];
    return (await this.views(rows)).filter((l) => suits.includes(l.product.audience)).map((l) => ({ ...l, thumb: l.image && `${l.image}&size=thumb` }));
  }

  /** Forget one garment's looks on the current twin: the pictures go, and trying it again makes a new one. */
  async forget(userId: string, variantId: string) {
    const prefix = twinKeyPrefix(await this.twins.current(userId));
    const gens = prefix
      ? await this.prisma.generation.findMany({ where: { userId, variantId, cacheKey: { startsWith: prefix }, status: { in: ["DELIVERED", "WITHHELD", "FAILED"] } }, select: { id: true, outputPath: true } })
      : [];
    if (!gens.length) throw new NotFoundException("Look not found");
    const ids = gens.map((g) => g.id);
    await this.prisma.look.updateMany({ where: { userId, generationId: { in: ids } }, data: { savedAt: null } });
    await this.prisma.generation.deleteMany({ where: { id: { in: ids } } });
    for (const g of gens) if (g.outputPath) await this.storage.remove(g.outputPath);
    return { removed: ids.length };
  }

  /**
   * The shopper's library: everything tried on the current twin and everything saved, newest first, one per garment
   * colour, with its public link when it has one.
   */
  async library(userId: string) {
    const [tried, saved, shares] = await Promise.all([
      this.tried(userId),
      this.rows({ userId, savedAt: { not: null } }, { savedAt: "desc" }).then((r) => this.views(r)),
      this.prisma.lookShare.findMany({ where: { userId }, select: { token: true, generationId: true, views: true } }),
    ]);
    const kept = new Set(saved.map((l) => l.variant.id));
    const here = new Set(tried.map((l) => l.variant.id));
    const older = saved.filter((l, i) => !here.has(l.variant.id) && l.image && saved.findIndex((x) => x.variant.id === l.variant.id) === i);
    const gens = new Map((await this.prisma.look.findMany({ where: { id: { in: [...tried, ...older].map((l) => l.id) } }, select: { id: true, generationId: true, createdAt: true } })).map((l) => [l.id, l]));
    return [...tried, ...older.map((l) => ({ ...l, thumb: l.image && `${l.image}&size=thumb` }))]
      .map((l) => {
        const g = gens.get(l.id);
        const share = shares.find((s) => s.generationId === g?.generationId);
        return { ...l, saved: kept.has(l.variant.id), at: g?.createdAt ?? null, canShare: l.product.tryOn === "PUBLIC", share: share ? { url: this.shareUrl(share.token), views: share.views } : null };
      })
      .sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0));
  }

  /** Keep or unkeep a garment colour, whichever of its looks the heart was set on. */
  async keep(userId: string, variantId: string, saved: boolean) {
    const look = await this.prisma.look.findFirst({ where: { userId, variantId, generation: { status: "DELIVERED" } }, orderBy: { createdAt: "desc" } });
    if (!look) throw new NotFoundException("Look not found");
    await this.prisma.look.updateMany({ where: { userId, variantId, savedAt: { not: null } }, data: { savedAt: null } });
    if (saved) await this.prisma.look.update({ where: { id: look.id }, data: { savedAt: new Date() } });
    return { saved };
  }

  /** Remove looks for good: pictures, hearts and public links. */
  async removeAll(userId: string, variantIds: string[]) {
    const gens = await this.prisma.generation.findMany({ where: { userId, variantId: { in: variantIds }, status: { in: ["DELIVERED", "WITHHELD", "FAILED"] } }, select: { id: true, outputPath: true } });
    await this.prisma.look.updateMany({ where: { userId, variantId: { in: variantIds } }, data: { savedAt: null } });
    await this.prisma.generation.deleteMany({ where: { id: { in: gens.map((g) => g.id) } } }); // its public link goes with it
    for (const g of gens) if (g.outputPath) await this.storage.remove(g.outputPath);
    return { removed: gens.length };
  }

  private shareUrl = (token: string) => `${config.webUrl}/l/${token}`;

  /** The shopper's own finished look, with its picture. */
  private async finished(id: string, userId: string) {
    const look = await this.prisma.look.findFirst({ where: { id, userId }, include: { generation: true } });
    if (!look?.generation?.outputPath || look.generation.status !== "DELIVERED") throw new NotFoundException("Look not found");
    return { look, gen: look.generation, path: look.generation.outputPath };
  }

  async share(id: string, userId: string) {
    const { look, gen } = await this.finished(id, userId);
    const product = await this.prisma.product.findUniqueOrThrow({ where: { id: look.productId }, select: { tryOn: true } });
    if (product.tryOn !== "PUBLIC") throw new ForbiddenException({ message: "The maker keeps try-ons of this piece private.", code: "TRYON_PRIVATE" });
    const row = await this.prisma.lookShare.upsert({ where: { generationId: gen.id }, update: {}, create: { token: randomBytes(12).toString("base64url"), userId, generationId: gen.id, productId: look.productId } });
    return { url: this.shareUrl(row.token), views: row.views };
  }

  async unshare(id: string, userId: string) {
    const look = await this.prisma.look.findFirst({ where: { id, userId }, select: { generationId: true } });
    if (!look) throw new NotFoundException("Look not found");
    if (look.generationId) await this.prisma.lookShare.deleteMany({ where: { generationId: look.generationId, userId } });
    return { ok: true };
  }

  async download(id: string, userId: string) {
    const { look, path } = await this.finished(id, userId);
    const { title, page } = await this.prisma.product.findUniqueOrThrow({ where: { id: look.productId }, select: { title: true, page: { select: { name: true } } } });
    return { data: await brandPicture(await this.storage.read(path), page.name), name: `nyambika-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "look"}.jpg` };
  }

  /** What a public link shows. The maker's and the shopper's choices are read each time, so both stop it at once. */
  private async shared(token: string) {
    const s = await this.prisma.lookShare.findUnique({ where: { token }, include: { generation: { include: { variant: true } } } });
    const product = s && (await this.prisma.product.findFirst({ where: { id: s.productId, tryOn: "PUBLIC", status: "PUBLISHED", page: { status: "PUBLISHED" } }, include: { page: true } }));
    if (!s?.generation.outputPath || !product) throw new NotFoundException("This look is no longer shared");
    return { s, product, path: s.generation.outputPath };
  }

  async publicLook(token: string) {
    const { s, product } = await this.shared(token);
    await this.prisma.lookShare.update({ where: { token }, data: { views: { increment: 1 } } });
    return {
      image: `/api/looks/shared/${token}/image`,
      garment: { id: product.id, title: product.title, priceRwf: product.priceRwf, colour: s.generation.variant.colourName, image: this.storage.publicUrl(s.generation.variant.imagePath) },
      maker: { name: product.page.name, handle: product.page.handle, verified: product.page.verified },
    };
  }

  async publicImage(token: string) {
    const { product, path } = await this.shared(token);
    return brandPicture(await this.storage.read(path), product.page.name, 1200);
  }

  rows(where: Prisma.LookWhereInput, orderBy: Prisma.LookOrderByWithRelationInput = { rank: "asc" }) {
    return this.prisma.look.findMany({ where, include: lookInclude, orderBy });
  }
}

@Controller("looks")
export class LooksController {
  constructor(
    private prisma: PrismaService,
    private looks: LooksService,
    private pilot: PilotService,
  ) {}

  /** Try one product on the twin (Maker Space "Try on me"). */
  @Post("try")
  async tryOn(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const { variantId } = parse(z.object({ variantId: z.string() }), body);
    await this.pilot.assertShopper(user.id);
    const variant = await this.prisma.variant.findUnique({ where: { id: variantId }, include: { product: true } });
    if (!variant || variant.product.status !== "PUBLISHED") throw new NotFoundException("This item isn't available");
    assertSuits(variant.product.audience, await wearsOf(this.prisma, user.id)); // before a look is created
    const session = await this.prisma.intentSession.create({
      data: { userId: user.id, input: `try:${variant.product.title}`, source: "direct", intent: {} },
    });
    const look = await this.looks.create(user.id, session.id, variant.productId, variant.id, 0);
    await this.looks.render(look.id);
    return this.looks.view(look.id, user.id);
  }

  @Get("saved")
  async saved(@CurrentUser() user: AuthUser) {
    return this.looks.views(await this.looks.rows({ userId: user.id, savedAt: { not: null } }, { savedAt: "desc" }));
  }

  /** MyTwin: everything tried on, so nothing is made twice. */
  @Get("tried")
  tried(@CurrentUser() user: AuthUser) {
    return this.looks.tried(user.id);
  }

  @Delete("tried/:variantId")
  forget(@Param("variantId") variantId: string, @CurrentUser() user: AuthUser) {
    return this.looks.forget(user.id, variantId);
  }

  @Get("library")
  library(@CurrentUser() user: AuthUser) {
    return this.looks.library(user.id);
  }

  @Patch("library/:variantId")
  keep(@Param("variantId") variantId: string, @CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.looks.keep(user.id, variantId, parse(z.object({ saved: z.boolean() }), body).saved);
  }

  @Post("library/remove")
  removeAll(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.looks.removeAll(user.id, parse(z.object({ variantIds: z.array(z.string()).min(1).max(200) }), body).variantIds);
  }

  @Public()
  @Get("shared/:token")
  shared(@Param("token") token: string) {
    return this.looks.publicLook(token);
  }

  @Public()
  @Get("shared/:token/image")
  async sharedImage(@Param("token") token: string, @Res() res: Response) {
    const data = await this.looks.publicImage(token);
    res.setHeader("content-type", "image/jpeg");
    res.setHeader("cache-control", "no-store"); // turned off means gone, also from caches
    res.setHeader("x-robots-tag", "noindex, noimageindex");
    res.send(data);
  }

  @Post(":id/share")
  share(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.looks.share(id, user.id);
  }

  @Delete(":id/share")
  unshare(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.looks.unshare(id, user.id);
  }

  @Get(":id/download")
  async download(@Param("id") id: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
    const { data, name } = await this.looks.download(id, user.id);
    res.setHeader("content-type", "image/jpeg");
    res.setHeader("content-disposition", `attachment; filename="${name}"`);
    res.setHeader("cache-control", "private, no-store");
    res.send(data);
  }

  @Get(":id/body")
  body(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.looks.body(id, user.id);
  }

  @Get(":id")
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.looks.view(id, user.id);
  }

  /** Double-tap save. HD is rendered on save (preview tier first, plan §4.4). */
  @Post(":id/save")
  async save(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    const look = await this.prisma.look.findFirstOrThrow({ where: { id, userId: user.id } });
    const savedAt = look.savedAt ? null : new Date();
    await this.prisma.look.update({ where: { id }, data: { savedAt } });
    if (savedAt && process.env.HD_ON_SAVE !== "0") await this.looks.render(id, "HD").catch(() => undefined);
    return this.looks.view(id, user.id);
  }

  /** Colour ring: snap to one of the maker's real variants (R1 scope, CR-08). */
  @Post(":id/variant")
  async variant(@Param("id") id: string, @CurrentUser() user: AuthUser, @Body() body: unknown) {
    const { variantId } = parse(z.object({ variantId: z.string() }), body);
    const look = await this.prisma.look.findFirstOrThrow({ where: { id, userId: user.id } });
    const v = await this.prisma.variant.findFirstOrThrow({ where: { id: variantId, productId: look.productId } });
    await this.prisma.look.update({ where: { id }, data: { variantId: v.id, generationId: null } });
    await this.looks.render(id);
    return this.looks.view(id, user.id);
  }
}

@Module({
  imports: [TwinModule],
  controllers: [LooksController],
  providers: [LooksService, GenerationService],
  exports: [LooksService, GenerationService],
})
export class LooksModule {}
