import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Logger, Module, NotFoundException, OnModuleDestroy, OnModuleInit, Post } from "@nestjs/common";
import type { MorningLook } from "@prisma/client";
import { suitsShopper } from "@nyambika/contracts";
import { z } from "zod";
import { AiClient } from "../../common/ai.client";
import { wearsOf } from "../../common/audience";
import { AuthUser, CurrentUser } from "../../common/auth";
import { ConsentService } from "../../common/consent.service";
import { MessagingService } from "../../common/messaging.service";
import { MeteringService } from "../../common/metering.service";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { parse } from "../../common/zod";
import { GenerationService } from "../looks/generation.service";
import { LooksModule, LooksService } from "../looks/looks.module";
import { ShopModule, ShopService } from "../shop/shop.module";
import { TwinModule, TwinService } from "../twin/twin.module";
import { WardrobeModule, WardrobeService } from "../wardrobe/wardrobe.module";
import { dress, twinKeyOf } from "./layers";
import { kigaliDay, type Owned, outfitKey, pickOutfits, PLACES, type Weather, weatherWords } from "./morning-rules";

/**
 * Habits (Wave 3, docs/business/tryon-magic-features.md):
 * - Morning mirror: each morning, the shopper's twin in an outfit from what they own, chosen for the day's weather
 *   and their plans; another one on request. Made before they wake, sent as one notification.
 * - Everyone already dressed: the shop shown on their twin. The pieces they are most likely to want are made in
 *   quiet hours, a few a night, within their daily try-on allowance.
 */
const MORNING_JOB = "morning";
/** Pieces dressed on the twin per night (the Mac makes one in about 90 s). */
const DRESS_PER_NIGHT = 6;
/** Morning pictures someone can ask for in a day, the first included. */
const MORNING_MAX = 4;
/** Looks that count toward the day's four: not ones that failed or that the guard held back. */
const counts = (s: { status: string }) => s.status !== "FAILED" && s.status !== "WITHHELD";

const Settings = z.object({
  morning: z.boolean().optional(),
  morningHour: z.number().int().min(5).max(10).optional(),
  place: z.enum(Object.keys(PLACES) as [string, ...string[]]).optional(),
  dressShop: z.boolean().optional(),
});

@Injectable()
export class HabitsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("Habits");
  private timer?: NodeJS.Timeout;
  private weather = new Map<string, { at: number; w: Weather | null }>();

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private ai: AiClient,
    private twins: TwinService,
    private metering: MeteringService,
    private consent: ConsentService,
    private messaging: MessagingService,
    private generations: GenerationService,
    private wardrobe: WardrobeService,
    private shop: ShopService,
    private looks: LooksService,
  ) {}

  onModuleInit() {
    this.generations.handle(MORNING_JOB, (job) => this.run(job.data.id as string));
    if (process.env.NODE_ENV !== "test") this.timer = setInterval(() => void this.tick().catch((e: Error) => this.log.warn(e.message)), 10 * 60_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ── settings ───────────────────────────────────────────────────────────

  async habit(userId: string) {
    return (await this.prisma.habit.findUnique({ where: { userId } })) ?? { userId, morning: false, morningHour: 7, place: "Kigali", dressShop: false, dressedAt: null };
  }

  async settings(userId: string, body: unknown) {
    const s = parse(Settings, body);
    const h = await this.prisma.habit.upsert({ where: { userId }, create: { userId, ...s }, update: s });
    // Turned on: the first picture now, not tomorrow.
    if (s.morning) await this.today(userId).catch((e: Error) => this.log.warn(`morning ${userId}: ${e.message}`));
    if (s.dressShop) await this.dressShop(userId).catch((e: Error) => this.log.warn(`dress shop ${userId}: ${e.message}`));
    return h;
  }

  // ── weather ────────────────────────────────────────────────────────────

  /** The day's weather for a town (Open-Meteo, no key). Cached an hour; none if the service cannot be reached. */
  async weatherFor(place: string): Promise<Weather | null> {
    const hit = this.weather.get(place);
    if (hit && Date.now() - hit.at < 3600_000) return hit.w;
    const p = PLACES[place] ?? PLACES.Kigali;
    let w: Weather | null = null;
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&daily=temperature_2m_max,precipitation_probability_max,weather_code&timezone=Africa%2FKigali&forecast_days=1`;
      const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
      const d = (await r.json()) as { daily?: { temperature_2m_max: number[]; precipitation_probability_max: (number | null)[]; weather_code: number[] } };
      if (d.daily) w = { place, tempC: d.daily.temperature_2m_max[0], rain: (d.daily.precipitation_probability_max[0] ?? 0) >= 50, code: d.daily.weather_code[0] };
    } catch {
      w = null;
    }
    this.weather.set(place, { at: Date.now(), w });
    return w;
  }

  // ── morning mirror ─────────────────────────────────────────────────────

  /** Everything they own that can go on their twin: pieces bought here, and pieces added to their closet. */
  private async owned(userId: string): Promise<Owned[]> {
    const wears = await wearsOf(this.prisma, userId);
    const bought = (await this.wardrobe.owned(userId)).filter((o) => suitsShopper(o.audience, wears) && o.slot);
    const variants = await this.prisma.variant.findMany({ where: { id: { in: bought.map((b) => b.variantId) }, cutoutPath: { not: null } }, select: { id: true, cutoutPath: true } });
    const cut = new Map(variants.map((v) => [v.id, v.cutoutPath!]));
    const closet = await this.prisma.ownPiece.findMany({ where: { userId, owned: true }, orderBy: { createdAt: "desc" }, take: 60 });
    return [
      ...bought.filter((b) => cut.has(b.variantId)).map((b) => ({ kind: "VARIANT" as const, id: b.variantId, category: b.category, title: b.title, colourHex: b.colourHex, cutoutPath: cut.get(b.variantId)! })),
      ...closet.map((c) => ({ kind: "OWN" as const, id: c.id, category: c.category, title: c.title, colourHex: c.colourHex, cutoutPath: c.cutoutPath })),
    ];
  }

  /** Their plans today: a dated occasion in their wardrobe planner. */
  private async plan(userId: string, day: string) {
    const from = new Date(`${day}T00:00:00+02:00`);
    return this.prisma.wardrobeEvent.findFirst({ where: { userId, date: { gte: from, lt: new Date(from.getTime() + 86400_000) } } });
  }

  private view(m: MorningLook) {
    const items = m.items as unknown as Owned[];
    return {
      id: m.id,
      rank: m.rank,
      status: m.status,
      reason: m.reason,
      weather: m.weather ? weatherWords(m.weather as unknown as Weather) : "",
      items: items.map((i) => ({ id: i.id, kind: i.kind, category: i.category, title: i.title, colourHex: i.colourHex, cutout: this.storage.sign(i.cutoutPath, "look") })),
      image: m.outputPath ? this.storage.sign(m.outputPath, "look") : null,
      createdAt: m.createdAt,
    };
  }

  async morning(userId: string) {
    const { day } = kigaliDay();
    const habit = await this.habit(userId);
    const rows = await this.prisma.morningLook.findMany({ where: { userId, day }, orderBy: { rank: "asc" } });
    const owned = await this.owned(userId);
    // "Another" only while there is one: under the day's four, and an outfit not shown yet.
    const more = rows.filter(counts).length < MORNING_MAX && Boolean(owned.length && (await this.nextPick(userId, day, owned, rows)));
    return { habit, day, weather: weatherWords(await this.weatherFor(habit.place)), owned: owned.length, looks: rows.map((r) => this.view(r)), more };
  }

  /** Today's first picture (made once). */
  async today(userId: string) {
    const { day } = kigaliDay();
    const shown = await this.prisma.morningLook.findMany({ where: { userId, day }, select: { status: true } });
    if (shown.some(counts)) return this.morning(userId);
    return this.next(userId);
  }

  /** One more outfit for today ("swipe for another"): the next best one not shown yet. */
  async next(userId: string) {
    const { day } = kigaliDay();
    const shown = await this.prisma.morningLook.findMany({ where: { userId, day }, orderBy: { rank: "asc" } });
    const live = shown.filter(counts);
    if (live.length >= MORNING_MAX) throw new BadRequestException({ message: "That's today's mornings. More tomorrow.", code: "MORNING_MAX" });
    if (shown.some((s) => ["QUEUED", "GENERATING"].includes(s.status))) return this.morning(userId);
    const owned = await this.owned(userId);
    if (!owned.length) throw new BadRequestException({ message: "Add what you own first: one photo of your clothes.", code: "NOTHING_OWNED" });
    const weather = await this.weatherFor((await this.habit(userId)).place);
    const pick = await this.nextPick(userId, day, owned, shown);
    if (!pick) throw new BadRequestException({ message: "That's every outfit from what you own. Add more to your closet.", code: "NO_MORE" });
    const plan = live.length === 0 ? await this.plan(userId, day) : null;
    const reason = plan ? `For ${plan.title} today` : pick.reason;
    await this.assertCanMake(userId);
    const rank = shown.length ? Math.max(...shown.map((s) => s.rank)) + 1 : 0;
    const row = await this.prisma.morningLook.create({
      data: { userId, day, rank, items: pick.items as unknown as object, weather: (weather ?? undefined) as object | undefined, reason, status: "QUEUED", twinKey: await twinKeyOf(this.twins, userId) },
    });
    await this.generations.enqueue(MORNING_JOB, { id: row.id }, `morning-${row.id}`);
    return this.morning(userId);
  }

  /** The best outfit not shown today, leaving out what was worn the last few days and pieces the guard held back. */
  private async nextPick(userId: string, day: string, owned: Owned[], shown: { items: unknown }[]) {
    const weather = await this.weatherFor((await this.habit(userId)).place);
    const since = new Date(Date.now() - 3 * 86400_000);
    const before = await this.prisma.morningLook.findMany({ where: { userId, createdAt: { gte: since }, day: { not: day } }, select: { items: true } });
    const recent = new Set(before.flatMap((b) => (b.items as unknown as Owned[]).map((i) => i.id)));
    const used = new Set(shown.map((s) => outfitKey(s.items as unknown as Owned[])));
    // A piece the quality guard held back lately (a cut-out the try-on misreads) is left out for a month.
    const held = await this.heldBack(userId);
    return pickOutfits(owned.filter((o) => !held.has(o.id)), weather, recent).find((p) => !used.has(outfitKey(p.items))) ?? null;
  }

  private async heldBack(userId: string) {
    const rows = await this.prisma.morningLook.findMany({ where: { userId, status: "WITHHELD", createdAt: { gte: new Date(Date.now() - 30 * 86400_000) } }, select: { guard: true } });
    return new Set(rows.map((r) => (r.guard as { held?: string } | null)?.held).filter((x): x is string => Boolean(x)));
  }

  private async assertCanMake(userId: string) {
    const twin = await this.twins.current(userId);
    if (!twin) throw new BadRequestException({ message: "Make your twin first.", code: "NO_TWIN" });
    if (!(await this.consent.has(userId, "TRYON_GENERATION"))) throw new ForbiddenException({ message: "You paused looks on your twin. Turn them back on in the Trust centre.", code: "CONSENT_WITHDRAWN", purpose: "TRYON_GENERATION" });
    await this.metering.assertBudgetOpen();
    await this.metering.assertDailyCap(userId);
  }

  private async run(id: string) {
    const claimed = await this.prisma.morningLook.updateMany({ where: { id, status: "QUEUED" }, data: { status: "GENERATING" } });
    if (!claimed.count) return;
    const m = await this.prisma.morningLook.findUniqueOrThrow({ where: { id } });
    try {
      const items = m.items as unknown as Owned[];
      const r = await dress({ ai: this.ai, twins: this.twins, prisma: this.prisma, storage: this.storage }, m.userId, items, `morning:${id}`);
      const outputPath = r.image ? await this.storage.put(`private/morning/${m.userId}/${id}.png`, r.image) : null;
      await this.prisma.morningLook.update({ where: { id }, data: { status: r.status, outputPath, guard: { ...r.guard, held: r.held?.id } as object, twinKey: r.twinKey } });
      if (r.status === "WITHHELD") {
        // Held back: straight on to the next best outfit without that piece, a few times at most.
        const today = await this.prisma.morningLook.count({ where: { userId: m.userId, day: m.day, status: "WITHHELD" } });
        if (today < 3) await this.next(m.userId).catch(() => undefined);
      }
      if (r.status === "DELIVERED") {
        const model = await this.generations.model("PREVIEW");
        await this.metering.record("TRYON", await this.metering.resolveSource(m.userId, ""), model.costRwf * items.length, m.userId, null, id);
      }
    } catch (e) {
      await this.prisma.morningLook.update({ where: { id }, data: { status: "FAILED", guard: { error: (e as Error).message } } });
    }
    await this.notify(m.userId).catch(() => undefined);
  }

  /** One notification a morning, at their hour, once the picture is ready. */
  private async notify(userId: string) {
    const habit = await this.prisma.habit.findUnique({ where: { userId } });
    const { day, hour } = kigaliDay();
    if (!habit?.morning || hour < habit.morningHour) return;
    if (await this.prisma.morningLook.count({ where: { userId, day, notifiedAt: { not: null } } })) return;
    const first = await this.prisma.morningLook.findFirst({ where: { userId, day, status: "DELIVERED" }, orderBy: { rank: "asc" } });
    if (!first) return;
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { phone: true } });
    const items = (first.items as unknown as Owned[]).map((i) => i.title.toLowerCase()).join(" and ");
    const words = first.weather ? `${weatherWords(first.weather as unknown as Weather)}. ` : "";
    await this.messaging.send("PUSH", user.phone, "morning_mirror", `Good morning. ${words}Today: your ${items}.`, first.id);
    await this.prisma.morningLook.update({ where: { id: first.id }, data: { notifiedAt: new Date() } });
  }

  // ── everyone already dressed ───────────────────────────────────────────

  /** The pieces they are most likely to want, put on their twin: a few at a time, within their allowance. */
  async dressShop(userId: string) {
    const habit = await this.habit(userId);
    if (!habit.dressShop) return { queued: 0 };
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, phone: true } });
    const page = (await this.shop.browse(user as AuthUser, {})) as { items: { variantId: string; canTry: boolean; tried: boolean }[] };
    let queued = 0;
    for (const item of page.items.filter((i) => i.canTry && !i.tried)) {
      if (queued >= DRESS_PER_NIGHT) break;
      try {
        const variant = await this.prisma.variant.findUniqueOrThrow({ where: { id: item.variantId }, select: { productId: true, product: { select: { title: true } } } });
        const session = await this.prisma.intentSession.create({ data: { userId, input: `dressed:${variant.product.title}`, source: "dressed", intent: {} } });
        const look = await this.looks.create(userId, session.id, variant.productId, item.variantId, 0);
        await this.looks.render(look.id);
        queued++;
      } catch (e) {
        this.log.warn(`dress shop ${userId}: ${(e as Error).message}`);
        break; // the daily allowance or the budget: stop for tonight
      }
    }
    await this.prisma.habit.update({ where: { userId }, data: { dressedAt: new Date() } });
    return { queued };
  }

  /**
   * Every ten minutes: morning pictures are made in the three hours before someone's hour and sent at it; the shop is
   * dressed between 01:00 and 05:00, once a night.
   */
  async tick() {
    const { day, hour } = kigaliDay();
    const mornings = await this.prisma.habit.findMany({ where: { morning: true, morningHour: { lte: hour + 3 } } });
    for (const h of mornings) {
      const first = await this.prisma.morningLook.findUnique({ where: { userId_day_rank: { userId: h.userId, day, rank: 0 } } });
      if (!first) await this.today(h.userId).catch((e: Error) => this.log.warn(`morning ${h.userId}: ${e.message}`));
      else await this.notify(h.userId);
    }
    if (hour >= 1 && hour < 5) {
      const since = new Date(`${day}T00:00:00+02:00`);
      const due = await this.prisma.habit.findMany({ where: { dressShop: true, OR: [{ dressedAt: null }, { dressedAt: { lt: since } }] }, take: 20 });
      for (const h of due) await this.dressShop(h.userId).catch(() => undefined);
    }
  }
}

@Controller("habits")
export class HabitsController {
  constructor(private habits: HabitsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.habits.habit(user.id);
  }

  @Post()
  set(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.habits.settings(user.id, body);
  }

  @Get("morning")
  morning(@CurrentUser() user: AuthUser) {
    return this.habits.morning(user.id);
  }

  @Post("morning/today")
  today(@CurrentUser() user: AuthUser) {
    return this.habits.today(user.id);
  }

  @Post("morning/next")
  next(@CurrentUser() user: AuthUser) {
    return this.habits.next(user.id);
  }

  /** "Dress the shop on me" now, rather than tonight (the first few). */
  @Post("dress-shop")
  async dressShop(@CurrentUser() user: AuthUser) {
    const h = await this.habits.habit(user.id);
    if (!h.dressShop) throw new NotFoundException();
    return this.habits.dressShop(user.id);
  }
}

@Module({ imports: [TwinModule, LooksModule, WardrobeModule, ShopModule], controllers: [HabitsController], providers: [HabitsService], exports: [HabitsService] })
export class HabitsModule {}
