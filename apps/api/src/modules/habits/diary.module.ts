import { Body, Controller, Delete, Get, Injectable, Logger, Module, NotFoundException, OnModuleDestroy, OnModuleInit, Param, Patch, Post, Query } from "@nestjs/common";
import type { WearEntry } from "@prisma/client";
import { z } from "zod";
import { AuthUser, CurrentUser } from "../../common/auth";
import { MessagingService } from "../../common/messaging.service";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { parse } from "../../common/zod";
import { WardrobeModule, WardrobeService } from "../wardrobe/wardrobe.module";
import { type Candidate, DIARY_OCCASIONS, dayOf, hintText, lastFor, occasionOf, suggestNext, type Worn } from "./diary-rules";

const SOURCES = ["LOOK", "MORNING", "OWN", "OWNED", "OUTFIT"] as const;
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Add = z.object({
  source: z.enum(SOURCES),
  sourceId: z.string().min(1),
  day: Day.optional(),
  occasion: z.enum(DIARY_OCCASIONS).nullish(),
  withWhom: z.string().trim().max(80).nullish(),
  eventId: z.string().nullish(),
});
const Edit = z.object({ day: Day.optional(), occasion: z.enum(DIARY_OCCASIONS).nullish(), withWhom: z.string().trim().max(80).nullish() });

interface Piece { title: string; colourHex: string | null; category: string }
interface Found { title: string; pieces: Piece[]; imagePath: string | null; imagePublic: boolean; eventId?: string | null; occasion?: string | null }

/**
 * Look diary: "I wore this" in one tap, a private timeline of what was worn, when, where and with whom, and one gentle
 * hint before an event ("Last family event you wore the green kitenge. Try the gold one?"). Nothing here is shared.
 */
@Injectable()
export class DiaryService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("Diary");
  private timer?: NodeJS.Timeout;

  constructor(private prisma: PrismaService, private storage: StorageService, private wardrobe: WardrobeService, private messaging: MessagingService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => void this.nudge().catch((e: Error) => this.log.warn(e.message)), 3600_000);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private view(e: WearEntry) {
    return {
      id: e.id,
      day: e.wornOn.toISOString().slice(0, 10),
      source: e.source,
      sourceId: e.sourceId,
      title: e.title,
      pieces: e.pieces as unknown as Piece[],
      image: e.imagePath ? (e.imagePublic ? e.imagePath : this.storage.sign(e.imagePath, "look")) : null,
      occasion: e.occasion,
      withWhom: e.withWhom,
      eventId: e.eventId,
    };
  }

  async list(userId: string) {
    const rows = await this.prisma.wearEntry.findMany({ where: { userId }, orderBy: [{ wornOn: "desc" }, { createdAt: "desc" }], take: 200 });
    const soon = await this.prisma.wardrobeEvent.findMany({ where: { userId, date: { gte: dayOf(), lte: new Date(Date.now() + 30 * 86400_000) } }, orderBy: { date: "asc" }, take: 5 });
    const upcoming = [];
    for (const e of soon) {
      const occasion = occasionOf(e.occasion) ?? occasionOf(e.title);
      upcoming.push({ eventId: e.id, title: e.title, day: e.date.toISOString().slice(0, 10), occasion, hint: occasion ? await this.hint(userId, occasion) : null });
    }
    return { entries: rows.map((r) => this.view(r)), upcoming, occasions: DIARY_OCCASIONS };
  }

  /** Which sources were already marked as worn today (so the buttons show it). */
  async today(userId: string) {
    const rows = await this.prisma.wearEntry.findMany({ where: { userId, wornOn: dayOf() }, select: { id: true, source: true, sourceId: true, occasion: true } });
    return rows;
  }

  async add(userId: string, body: unknown) {
    const req = parse(Add, body);
    const wornOn = dayOf(req.day);
    const found = await this.find(userId, req.source, req.sourceId);
    // An event that day says where it was worn, unless they said otherwise.
    const event = req.eventId
      ? await this.prisma.wardrobeEvent.findFirst({ where: { id: req.eventId, userId } })
      : (found.eventId ? await this.prisma.wardrobeEvent.findFirst({ where: { id: found.eventId, userId } }) : null) ??
        (await this.prisma.wardrobeEvent.findFirst({ where: { userId, date: { gte: new Date(+wornOn - 12 * 3600_000), lt: new Date(+wornOn + 12 * 3600_000) } } }));
    const occasion = req.occasion ?? found.occasion ?? (event ? occasionOf(event.occasion) ?? occasionOf(event.title) : null);
    const data = { title: found.title, pieces: found.pieces as unknown as object, imagePath: found.imagePath, imagePublic: found.imagePublic, occasion, withWhom: req.withWhom ?? null, eventId: event?.id ?? null };
    const row = await this.prisma.wearEntry.upsert({
      where: { userId_source_sourceId_wornOn: { userId, source: req.source, sourceId: req.sourceId, wornOn } },
      create: { userId, wornOn, source: req.source, sourceId: req.sourceId, ...data },
      update: { occasion: data.occasion, withWhom: data.withWhom, eventId: data.eventId },
    });
    return this.view(row);
  }

  async edit(userId: string, id: string, body: unknown) {
    const req = parse(Edit, body);
    const row = await this.prisma.wearEntry.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException();
    const updated = await this.prisma.wearEntry.update({
      where: { id },
      data: { ...(req.day ? { wornOn: dayOf(req.day) } : {}), ...(req.occasion !== undefined ? { occasion: req.occasion } : {}), ...(req.withWhom !== undefined ? { withWhom: req.withWhom || null } : {}) },
    });
    return this.view(updated);
  }

  async remove(userId: string, id: string) {
    const r = await this.prisma.wearEntry.deleteMany({ where: { id, userId } });
    if (!r.count) throw new NotFoundException();
    return { ok: true };
  }

  /** The hint for one of their events, if that kind of day is in the diary. */
  async forEvent(userId: string, id: string) {
    const e = await this.prisma.wardrobeEvent.findFirst({ where: { id, userId } });
    if (!e) throw new NotFoundException();
    const occasion = occasionOf(e.occasion) ?? occasionOf(e.title);
    return { occasion, hint: occasion ? await this.hint(userId, occasion) : null };
  }

  /** "Last family event (March) you wore …. Try …?" from their own diary and what they own. */
  async hint(userId: string, occasion: string) {
    const rows = await this.prisma.wearEntry.findMany({ where: { userId }, orderBy: { wornOn: "desc" }, take: 300 });
    const worn: Worn[] = rows.map((r) => ({ id: r.id, title: r.title, colourHex: (r.pieces as unknown as Piece[])[0]?.colourHex ?? null, wornOn: r.wornOn, occasion: r.occasion, category: (r.pieces as unknown as Piece[]).length === 1 ? (r.pieces as unknown as Piece[])[0].category : null }));
    const last = lastFor(worn, occasion);
    if (!last) return null;
    const suggest = suggestNext(last, await this.candidates(userId), worn);
    const lastRow = rows.find((r) => r.id === last.id)!;
    return { text: hintText(occasion, last, suggest), last: { title: last.title, day: last.wornOn.toISOString().slice(0, 10), image: this.view(lastRow).image }, suggest: suggest ? { title: suggest.title, image: suggest.image } : null };
  }

  /** What they own: closet pieces and bought pieces, one at a time (a whole outfit is a later idea). */
  private async candidates(userId: string): Promise<Candidate[]> {
    const own = await this.prisma.ownPiece.findMany({ where: { userId, owned: true } });
    const bought = await this.wardrobe.owned(userId).catch(() => []);
    return [
      ...own.map((p) => ({ id: p.id, title: p.title, colourHex: p.colourHex, image: this.storage.sign(p.outputPath ?? p.cutoutPath, "look"), source: "OWN", sourceId: p.id, category: p.category })),
      ...bought.map((b) => ({ id: b.id, title: b.title, colourHex: b.colourHex, image: b.image, source: "OWNED", sourceId: b.id, category: b.category })),
    ];
  }

  private async find(userId: string, source: (typeof SOURCES)[number], id: string): Promise<Found> {
    if (source === "MORNING") {
      const m = await this.prisma.morningLook.findFirst({ where: { id, userId } });
      if (!m) throw new NotFoundException();
      const items = m.items as unknown as { title: string; colourHex: string | null; category: string }[];
      return { title: items.map((i) => i.title).join(" + "), pieces: items.map((i) => ({ title: i.title, colourHex: i.colourHex, category: i.category })), imagePath: m.outputPath, imagePublic: false };
    }
    if (source === "OWN") {
      const p = await this.prisma.ownPiece.findFirst({ where: { id, userId } });
      if (!p) throw new NotFoundException();
      return { title: p.title, pieces: [{ title: p.title, colourHex: p.colourHex, category: p.category }], imagePath: p.outputPath ?? p.cutoutPath, imagePublic: false };
    }
    if (source === "OWNED") {
      const o = (await this.wardrobe.owned(userId)).find((x) => x.id === id);
      if (!o) throw new NotFoundException();
      return { title: o.title, pieces: [{ title: o.title, colourHex: o.colourHex, category: o.category }], imagePath: o.image, imagePublic: true };
    }
    if (source === "LOOK") {
      const l = await this.prisma.look.findFirst({ where: { id, userId }, include: { generation: true } });
      if (!l) throw new NotFoundException();
      const v = await this.prisma.variant.findUniqueOrThrow({ where: { id: l.variantId }, include: { product: true } });
      const out = l.generation?.status === "DELIVERED" ? l.generation.outputPath : null;
      return { title: v.product.title, pieces: [{ title: v.product.title, colourHex: v.colourHex, category: v.product.category }], imagePath: out ?? v.cutoutPath ?? v.imagePath, imagePublic: !out };
    }
    const o = await this.prisma.wardrobeOutfit.findFirst({ where: { id, userId }, include: { event: true } });
    if (!o) throw new NotFoundException();
    const items = o.items as unknown as { variantId: string; category: string }[];
    const vs = await this.prisma.variant.findMany({ where: { id: { in: items.map((i) => i.variantId) } }, include: { product: true } });
    const pieces = items.map((i) => {
      const v = vs.find((x) => x.id === i.variantId);
      return { title: v?.product.title ?? "Piece", colourHex: v?.colourHex ?? null, category: i.category };
    });
    return { title: pieces.map((p) => p.title).join(" + "), pieces, imagePath: o.status === "DELIVERED" ? o.outputPath : null, imagePublic: false, eventId: o.eventId, occasion: occasionOf(o.event.occasion) ?? occasionOf(o.event.title) };
  }

  /** Once, the day before an event (or that morning): the last time they dressed for that kind of day. */
  async nudge(now = new Date()) {
    const soon = await this.prisma.wardrobeEvent.findMany({ where: { diaryHintAt: null, date: { gte: now, lte: new Date(+now + 36 * 3600_000) } }, take: 100 });
    let sent = 0;
    for (const e of soon) {
      const occasion = occasionOf(e.occasion) ?? occasionOf(e.title);
      const hint = occasion ? await this.hint(e.userId, occasion) : null;
      if (!hint) continue;
      const claimed = await this.prisma.wardrobeEvent.updateMany({ where: { id: e.id, diaryHintAt: null }, data: { diaryHintAt: now } });
      if (!claimed.count) continue;
      const user = await this.prisma.user.findUnique({ where: { id: e.userId }, select: { phone: true, deletedAt: true } });
      if (!user || user.deletedAt) continue;
      const when = +e.date - +now < 12 * 3600_000 ? "today" : "tomorrow";
      await this.messaging.send("PUSH", user.phone, "diary_hint", `${e.title} ${when}. ${hint.text}`, e.id);
      sent++;
    }
    return { sent };
  }
}

@Controller("diary")
export class DiaryController {
  constructor(private diary: DiaryService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.diary.list(user.id);
  }

  @Get("today")
  today(@CurrentUser() user: AuthUser) {
    return this.diary.today(user.id);
  }

  @Get("event/:id")
  forEvent(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.diary.forEvent(user.id, id);
  }

  @Get("hint")
  hint(@CurrentUser() user: AuthUser, @Query("occasion") occasion: string) {
    return this.diary.hint(user.id, occasion);
  }

  @Post()
  add(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.diary.add(user.id, body);
  }

  @Patch(":id")
  edit(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.diary.edit(user.id, id, body);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.diary.remove(user.id, id);
  }
}

@Module({
  imports: [WardrobeModule],
  controllers: [DiaryController],
  providers: [DiaryService],
  exports: [DiaryService],
})
export class DiaryModule {}
