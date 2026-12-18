import { BadRequestException, Body, Controller, ForbiddenException, Get, Global, HttpException, Injectable, Module, NotFoundException, Param, Post, Put } from "@nestjs/common";
import { z } from "zod";
import { Access, AuthUser, CurrentUser } from "../../common/auth";
import { kigaliDayStart } from "../../common/kigali-day";
import { PrismaService } from "../../common/prisma.service";
import { parse } from "../../common/zod";
import { config } from "../../config";
import { PaymentsModule, PaymentsService } from "../payments/payments.module";

export interface TryOnSettings { open: boolean; freePerDay: number; priceRwf: number }

const KEYS = { closed: "ai.kill_switch", free: "tryon.free_per_day", price: "tryon.price_rwf" } as const;
const DEFAULTS = { freePerDay: 3, priceRwf: 0 };
/** A failed picture gives its pass back. */
const GAVE_BACK = ["FAILED", "WITHHELD"] as const;

/**
 * Who may try on, and what it costs. The maker decides per garment (`Product.tryOn`); the super admin sets how many
 * try-ons a day are free and the price after those (0, the default: all free). Checked where a picture is made, so no
 * screen can go around it.
 */
@Injectable()
export class TryOnPolicy {
  constructor(
    private prisma: PrismaService,
    private payments: PaymentsService,
  ) {}

  async settings(): Promise<TryOnSettings> {
    const rows = new Map((await this.prisma.featureFlag.findMany({ where: { key: { in: Object.values(KEYS) } } })).map((f) => [f.key, f]));
    const price = rows.get(KEYS.price);
    return {
      open: !rows.get(KEYS.closed)?.enabled,
      freePerDay: rows.get(KEYS.free)?.rollout ?? DEFAULTS.freePerDay,
      priceRwf: price?.enabled ? price.rollout : DEFAULTS.priceRwf,
    };
  }

  async save(s: TryOnSettings) {
    if (s.priceRwf > 0 && config.paymentsProvider !== "mock" && !process.env.PLATFORM_MOMO_MERCHANT)
      throw new BadRequestException("Set Nyambika's own Mobile Money merchant (PLATFORM_MOMO_MERCHANT) before charging for try-ons.");
    const put = (key: string, enabled: boolean, rollout: number, description: string) =>
      this.prisma.featureFlag.upsert({ where: { key }, update: { enabled, rollout }, create: { key, enabled, rollout, description } });
    await put(KEYS.free, true, s.freePerDay, "Try-ons a shopper gets free each day");
    await put(KEYS.price, s.priceRwf > 0, s.priceRwf, "RWF for one try-on after the free ones (off: all free)");
    await put(KEYS.closed, !s.open, 100, "Kill switch for AI spend");
    return this.settings();
  }

  private async freeUsed(userId: string) {
    return this.prisma.generation.count({
      where: { userId, tier: "PREVIEW", createdAt: { gte: kigaliDayStart() }, status: { notIn: [...GAVE_BACK] }, id: { notIn: await this.paidIds(userId) } },
    });
  }
  private async paidIds(userId: string) {
    return (await this.prisma.tryOnPass.findMany({ where: { userId, generationId: { not: null } }, select: { generationId: true } })).map((p) => p.generationId!);
  }

  /** Passes paid for and not used. */
  private async unused(userId: string) {
    const pending = await this.prisma.tryOnPass.findMany({ where: { userId, status: "PENDING" } });
    for (const p of pending) await this.check(p.id, userId); // they paid, then closed the app
    const passes = await this.prisma.tryOnPass.findMany({ where: { userId, status: "SUCCESSFUL" }, orderBy: { createdAt: "asc" } });
    return passes.filter((p) => !p.generationId);
  }

  /** Called before a new picture is made. Resolves to the pass to spend, or null when this one is free. */
  async admit(userId: string, tryOn: "PUBLIC" | "PRIVATE" | "OFF", tier: string): Promise<string | null> {
    if (tryOn === "OFF") throw new ForbiddenException({ message: "The maker doesn't offer trying this on.", code: "TRYON_OFF" });
    if (tier !== "PREVIEW") return null; // the sharper copy of a look they already have
    const { priceRwf, freePerDay } = await this.settings();
    if (!priceRwf || (await this.freeUsed(userId)) < freePerDay) return null;
    const [pass] = await this.unused(userId);
    if (!pass) throw new HttpException({ message: `Your free try-ons for today are used. The next one is RWF ${priceRwf.toLocaleString("en")}.`, code: "TRYON_PAY", priceRwf }, 402);
    return pass.id;
  }

  /** False when another request spent the same pass first. */
  async spend(passId: string, generationId: string) {
    return (await this.prisma.tryOnPass.updateMany({ where: { id: passId, generationId: null }, data: { generationId } })).count === 1;
  }

  /** The picture failed or was withheld: the shopper can use the pass again. */
  async giveBack(generationId: string) {
    await this.prisma.tryOnPass.updateMany({ where: { generationId }, data: { generationId: null } });
  }

  async mine(userId: string) {
    const s = await this.settings();
    if (!s.priceRwf) return { ...s, left: null, passes: 0 };
    return { ...s, left: Math.max(0, s.freePerDay - (await this.freeUsed(userId))), passes: (await this.unused(userId)).length };
  }

  async buy(userId: string, payerPhone: string, wallet: "MTN_MOMO" | "AIRTEL_MONEY") {
    const { priceRwf } = await this.settings();
    if (!priceRwf) throw new BadRequestException("Trying on is free.");
    const p = this.payments.provider();
    const { providerRef } = await p.requestToPay({ amountRwf: priceRwf, payerPhone, merchant: process.env.PLATFORM_MOMO_MERCHANT ?? "NYAMBIKA", reference: `tryon-${userId}-${Date.now()}`, wallet, note: "One try-on" });
    const pass = await this.prisma.tryOnPass.create({ data: { userId, amountRwf: priceRwf, provider: p.name, providerRef } });
    return { id: pass.id, status: pass.status, amountRwf: priceRwf };
  }

  async check(id: string, userId: string) {
    const pass = await this.prisma.tryOnPass.findFirst({ where: { id, userId } });
    if (!pass) throw new NotFoundException();
    if (pass.status !== "PENDING") return { id, status: pass.status };
    let status: string = await this.payments.provider().status(pass.providerRef).catch(() => "PENDING");
    if (status === "PENDING" && Date.now() - pass.createdAt.getTime() > 15 * 60_000) status = "FAILED";
    if (status !== "PENDING") await this.prisma.tryOnPass.updateMany({ where: { id, status: "PENDING" }, data: { status, settledAt: new Date() } });
    return { id, status };
  }
}

const Settings = z.object({ open: z.boolean(), freePerDay: z.number().int().min(0).max(50), priceRwf: z.number().int().min(0).max(50_000) });
const Buy = z.object({ payerPhone: z.string().regex(/^\+?[0-9]{9,15}$/), wallet: z.enum(["MTN_MOMO", "AIRTEL_MONEY"]) });

@Controller()
export class TryOnController {
  constructor(
    private policy: TryOnPolicy,
    private prisma: PrismaService,
    private access: Access,
  ) {}

  @Get("tryon/me")
  mine(@CurrentUser() user: AuthUser) {
    return this.policy.mine(user.id);
  }

  @Post("tryon/passes")
  buy(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const { payerPhone, wallet } = parse(Buy, body);
    return this.policy.buy(user.id, payerPhone, wallet);
  }

  @Get("tryon/passes/:id")
  check(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.policy.check(id, user.id);
  }

  private async superAdmin(userId: string) {
    if (!(await this.prisma.roleAssignment.count({ where: { userId, role: "HOST_ADMIN" } }))) throw new ForbiddenException("Super admin only");
  }

  @Get("admin/tryon")
  async settings(@CurrentUser() user: AuthUser) {
    await this.superAdmin(user.id);
    const [settings, access, sold, shares, today] = await Promise.all([
      this.policy.settings(),
      this.prisma.product.groupBy({ by: ["tryOn"], where: { status: "PUBLISHED" }, _count: true }),
      this.prisma.tryOnPass.aggregate({ where: { status: "SUCCESSFUL" }, _count: true, _sum: { amountRwf: true } }),
      this.prisma.lookShare.count(),
      this.prisma.generation.count({ where: { tier: "PREVIEW", status: "DELIVERED", createdAt: { gte: kigaliDayStart() } } }),
    ]);
    return { ...settings, garments: Object.fromEntries(access.map((a) => [a.tryOn, a._count])), sold: sold._count, earnedRwf: sold._sum.amountRwf ?? 0, shares, today };
  }

  @Put("admin/tryon")
  async save(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.superAdmin(user.id);
    const input = parse(Settings, body);
    const before = await this.policy.settings();
    const after = await this.policy.save(input);
    await this.access.audit(user.id, "admin.tryon", { before, after });
    return after;
  }
}

@Global()
@Module({ imports: [PaymentsModule], controllers: [TryOnController], providers: [TryOnPolicy], exports: [TryOnPolicy] })
export class TryOnModule {}
