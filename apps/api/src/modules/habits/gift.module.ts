import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, OnModuleInit, Param, Post } from "@nestjs/common";
import type { GiftAccess } from "@prisma/client";
import { audiencesFor, wearsOf } from "../../common/audience";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AiClient } from "../../common/ai.client";
import { AuthUser, CurrentUser } from "../../common/auth";
import { ConsentService } from "../../common/consent.service";
import { MeteringService } from "../../common/metering.service";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { parse } from "../../common/zod";
import { config } from "../../config";
import { CheckoutModule, CheckoutService } from "../checkout/checkout.module";
import { GenerationService } from "../looks/generation.service";
import { LooksModule } from "../looks/looks.module";
import { ShopModule, ShopService } from "../shop/shop.module";
import { MeasurementsService } from "../tailor/measurements";
import { TailorModule } from "../tailor/tailor.module";
import { TwinModule, TwinService } from "../twin/twin.module";
import { dress, twinKeyOf } from "./layers";

/**
 * Gift that fits (Wave 3): the owner of a twin gives one person a link. With it, that person sees pieces on the
 * owner's twin and the size that fits them, and can buy one as a gift. Never the owner's photo, measurements or
 * looks; the owner can take the link back at any time. What the giver looks at stays out of the owner's looks.
 */
const GIFT_JOB = "gift";
const Grant = z.object({ label: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(60).optional() });
const See = z.object({ variantId: z.string() });

const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] || "them";

@Injectable()
export class GiftService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private ai: AiClient,
    private twins: TwinService,
    private metering: MeteringService,
    private consent: ConsentService,
    private generations: GenerationService,
    private shop: ShopService,
    private sizes: MeasurementsService,
    private checkout: CheckoutService,
  ) {}

  onModuleInit() {
    this.generations.handle(GIFT_JOB, (job) => this.run(job.data.id as string));
  }

  // ── the owner ──────────────────────────────────────────────────────────

  async grants(ownerId: string) {
    const rows = await this.prisma.giftAccess.findMany({ where: { ownerId, revokedAt: null }, orderBy: { createdAt: "desc" } });
    const givers = await this.prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => (r.giverId ? [r.giverId] : [])) } }, select: { id: true, name: true } });
    // How many gifts, never what: a gift stays a surprise.
    const gifts = await this.prisma.order.groupBy({ by: ["giftAccessId"], where: { giftAccessId: { in: rows.map((r) => r.id) } }, _count: true });
    return rows.map((r) => ({
      id: r.id,
      label: r.label,
      link: `${config.webUrl}/g/${r.token}`,
      opened: Boolean(r.giverId),
      giver: firstName(givers.find((g) => g.id === r.giverId)?.name) ,
      gifts: gifts.find((g) => g.giftAccessId === r.id)?._count ?? 0,
      createdAt: r.createdAt,
    }));
  }

  async grant(ownerId: string, body: unknown) {
    const { label, name } = parse(Grant, body);
    // The giver sees only a first name: ask for one if the owner has none yet.
    const owner = await this.prisma.user.findUniqueOrThrow({ where: { id: ownerId }, select: { name: true } });
    if (!owner.name?.trim()) {
      if (!name) throw new BadRequestException({ message: "Add your first name: it is all they will see of you.", code: "NAME_NEEDED" });
      await this.prisma.user.update({ where: { id: ownerId }, data: { name } });
    }
    if (!(await this.twins.current(ownerId))) throw new BadRequestException({ message: "Make your twin first: the gift is chosen on it.", code: "NO_TWIN" });
    if ((await this.prisma.giftAccess.count({ where: { ownerId, revokedAt: null } })) >= 10) throw new BadRequestException("Keep up to 10 gift links. Take one back first.");
    await this.prisma.giftAccess.create({ data: { ownerId, label, token: randomBytes(12).toString("base64url") } });
    return this.grants(ownerId);
  }

  async revoke(ownerId: string, id: string) {
    const r = await this.prisma.giftAccess.updateMany({ where: { id, ownerId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw new NotFoundException();
    return this.grants(ownerId);
  }

  // ── the giver ──────────────────────────────────────────────────────────

  /** The link, for the person it was given to: the first to open it keeps it. */
  private async access(token: string, giverId: string): Promise<GiftAccess> {
    const a = await this.prisma.giftAccess.findUnique({ where: { token } });
    if (!a || a.revokedAt) throw new NotFoundException({ message: "This gift link was taken back.", code: "GIFT_GONE" });
    if (a.ownerId === giverId) throw new ForbiddenException({ message: "This is your own gift link: send it to someone.", code: "GIFT_OWN" });
    if (a.giverId && a.giverId !== giverId) throw new ForbiddenException({ message: "This gift link was given to someone else.", code: "GIFT_TAKEN" });
    if (!a.giverId) await this.prisma.giftAccess.update({ where: { id: a.id }, data: { giverId } });
    return a;
  }

  async open(token: string, giverId: string) {
    const a = await this.access(token, giverId);
    const owner = await this.prisma.user.findUniqueOrThrow({ where: { id: a.ownerId }, select: { name: true } });
    const who = audiencesFor(await wearsOf(this.prisma, a.ownerId));
    // The shop as the owner can wear it, ranked for everyone (the owner's taste is theirs).
    const page = (await this.shop.browse(null, { who: who.includes("MEN") && !who.includes("WOMEN") ? "men" : who.includes("WOMEN") && !who.includes("MEN") ? "women" : "all" })) as { items: { variantId: string; canTry: boolean }[] };
    const looks = await this.prisma.giftLook.findMany({ where: { accessId: a.id, twinKey: await twinKeyOf(this.twins, a.ownerId) } });
    return { name: firstName(owner.name), pieces: page.items.filter((i) => i.canTry).slice(0, 24), seen: looks.map((l) => this.lookView(l)) };
  }

  private lookView(l: { id: string; variantId: string; status: string; outputPath: string | null }) {
    return { id: l.id, variantId: l.variantId, status: l.status, image: l.outputPath ? this.storage.sign(l.outputPath, "look") : null };
  }

  /** A piece on the owner's twin, with their size. Paid from the giver's own try-on allowance. */
  async see(token: string, giverId: string, body: unknown) {
    const a = await this.access(token, giverId);
    const { variantId } = parse(See, body);
    const v = await this.prisma.variant.findUnique({ where: { id: variantId }, include: { product: true } });
    if (!v?.cutoutPath || v.product.status !== "PUBLISHED" || v.product.tryOn === "OFF") throw new NotFoundException("This piece can't be tried on");
    const wears = await wearsOf(this.prisma, a.ownerId);
    if (!audiencesFor(wears).includes(v.product.audience)) throw new BadRequestException({ message: "This piece is cut for someone else.", code: "AUDIENCE" });
    if (!(await this.consent.has(a.ownerId, "TRYON_GENERATION"))) throw new ForbiddenException({ message: "Looks on this twin are paused by its owner.", code: "CONSENT_WITHDRAWN" });
    const twinKey = await twinKeyOf(this.twins, a.ownerId);
    let look = await this.prisma.giftLook.findUnique({ where: { accessId_variantId_twinKey: { accessId: a.id, variantId, twinKey } } });
    if (!look || look.status === "FAILED" || look.status === "WITHHELD") {
      await this.metering.assertBudgetOpen();
      await this.metering.assertDailyCap(giverId);
      look = look
        ? await this.prisma.giftLook.update({ where: { id: look.id }, data: { status: "QUEUED", outputPath: null, guard: undefined } })
        : await this.prisma.giftLook.create({ data: { accessId: a.id, giverId, variantId, twinKey } });
      await this.generations.enqueue(GIFT_JOB, { id: look.id }, `gift-${look.id}-${Date.now()}`);
    }
    return this.look(token, giverId, variantId);
  }

  async look(token: string, giverId: string, variantId: string) {
    const a = await this.access(token, giverId);
    const v = await this.prisma.variant.findUnique({ where: { id: variantId }, include: { product: { include: { page: true } } } });
    if (!v) throw new NotFoundException();
    const look = await this.prisma.giftLook.findUnique({ where: { accessId_variantId_twinKey: { accessId: a.id, variantId, twinKey: await twinKeyOf(this.twins, a.ownerId) } } });
    // Only the size, never the measurements behind it.
    const r = await this.sizes.recommend(a.ownerId, v.productId, v.id);
    const rec = (r.recommendation ?? null) as { size?: string } | null;
    return {
      look: look ? this.lookView(look) : null,
      size: rec?.size && v.sizes.includes(rec.size) ? rec.size : null,
      sizes: v.sizes,
      piece: { productId: v.productId, variantId: v.id, title: v.product.title, colourName: v.colourName, priceRwf: v.product.priceRwf, maker: v.product.page.name, handle: v.product.page.handle, cutout: this.storage.publicUrl(v.cutoutPath) },
    };
  }

  /** Into the giver's bag, at the owner's size, marked as a gift for them. */
  async bag(token: string, giverId: string, body: unknown) {
    const a = await this.access(token, giverId);
    const { variantId, size } = parse(z.object({ variantId: z.string(), size: z.string().max(10) }), body);
    await this.checkout.add(giverId, { variantId, size, qty: 1 });
    await this.prisma.bagItem.updateMany({ where: { userId: giverId, variantId, size }, data: { giftAccessId: a.id } });
    return this.checkout.bag(giverId);
  }

  private async run(id: string) {
    const claimed = await this.prisma.giftLook.updateMany({ where: { id, status: "QUEUED" }, data: { status: "GENERATING" } });
    if (!claimed.count) return;
    const l = await this.prisma.giftLook.findUniqueOrThrow({ where: { id } });
    const a = await this.prisma.giftAccess.findUniqueOrThrow({ where: { id: l.accessId } });
    try {
      if (a.revokedAt) throw new Error("revoked");
      const v = await this.prisma.variant.findUniqueOrThrow({ where: { id: l.variantId }, include: { product: true } });
      const r = await dress({ ai: this.ai, twins: this.twins, prisma: this.prisma, storage: this.storage }, a.ownerId, [{ category: v.product.category, cutoutPath: v.cutoutPath! }], `gift:${id}`);
      const outputPath = r.image ? await this.storage.put(`private/gift/${a.id}/${id}.png`, r.image) : null;
      await this.prisma.giftLook.update({ where: { id }, data: { status: r.status, outputPath, guard: r.guard as object, twinKey: r.twinKey } });
      if (r.status === "DELIVERED") {
        const model = await this.generations.model("PREVIEW");
        await this.metering.record("TRYON", await this.metering.resolveSource(l.giverId, v.product.pageId), model.costRwf, l.giverId, null, id);
      }
    } catch (e) {
      await this.prisma.giftLook.update({ where: { id }, data: { status: "FAILED", guard: { error: (e as Error).message } } });
    }
  }
}

@Controller("gift")
export class GiftController {
  constructor(private gift: GiftService) {}

  @Get("access")
  grants(@CurrentUser() user: AuthUser) {
    return this.gift.grants(user.id);
  }

  @Post("access")
  grant(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.gift.grant(user.id, body);
  }

  @Delete("access/:id")
  revoke(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.gift.revoke(user.id, id);
  }

  @Get("to/:token")
  open(@CurrentUser() user: AuthUser, @Param("token") token: string) {
    return this.gift.open(token, user.id);
  }

  @Post("to/:token/see")
  see(@CurrentUser() user: AuthUser, @Param("token") token: string, @Body() body: unknown) {
    return this.gift.see(token, user.id, body);
  }

  @Get("to/:token/look/:variantId")
  look(@CurrentUser() user: AuthUser, @Param("token") token: string, @Param("variantId") variantId: string) {
    return this.gift.look(token, user.id, variantId);
  }

  @Post("to/:token/bag")
  bag(@CurrentUser() user: AuthUser, @Param("token") token: string, @Body() body: unknown) {
    return this.gift.bag(token, user.id, body);
  }
}

@Module({ imports: [TwinModule, LooksModule, ShopModule, TailorModule, CheckoutModule], controllers: [GiftController], providers: [GiftService] })
export class GiftModule {}
