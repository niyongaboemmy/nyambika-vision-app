import { Body, Controller, Delete, Get, Injectable, Logger, Module, NotFoundException, Param, Post } from "@nestjs/common";
import { Prisma, type OwnPiece } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AiClient } from "../../common/ai.client";
import { AuthUser, CurrentUser, Public } from "../../common/auth";
import { MessagingService } from "../../common/messaging.service";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { parse } from "../../common/zod";
import { config } from "../../config";
import { OwnModule } from "../own/own.wiring";
import { OwnService } from "../own/own.module";
import { MeasurementsService } from "../tailor/measurements";
import { TailorModule } from "../tailor/tailor.module";
import { TwinModule, TwinService } from "../twin/twin.module";
import { type Extent, type Row, sewMessage, sewSpec } from "./sew-rules";

const DAYS = 30;
const Send = z.object({
  pieceId: z.string().min(1),
  rows: z.array(z.object({ key: z.string().max(24), label: z.string().max(40), cm: z.number().min(0).max(300).nullable(), how: z.enum(["MEASURED", "TWIN", "TRYON", "USUAL"]) })).max(16),
  size: z.string().max(8).nullish(),
  note: z.string().trim().max(500).nullish(),
  toName: z.string().trim().max(60).nullish(),
  pageId: z.string().nullish(),
  sharePreview: z.boolean().default(false),
  sharePhone: z.boolean().default(true),
});

/**
 * Have it sewn: a garment someone brought (a photo of one they want made), on their twin, with the measurements to sew
 * it worked out for them: body numbers from their measurements or their twin's size, lengths from where the garment
 * sits on them in the try-on. Sent as a private link to any tailor, on Nyambika or not. A request only: the tailor
 * answers by WhatsApp or phone; no order or payment is made here.
 */
@Injectable()
export class SewService {
  private readonly log = new Logger("Sew");

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private ai: AiClient,
    private twins: TwinService,
    private measurements: MeasurementsService,
    private own: OwnService,
    private messaging: MessagingService,
  ) {}

  private async piece(userId: string, id: string) {
    const p = await this.prisma.ownPiece.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException();
    return p;
  }

  /** Where the garment sits on them, read once from the try-on against the twin it was made on. */
  private async extent(p: OwnPiece): Promise<Extent | null> {
    if (p.status !== "DELIVERED" || !p.outputPath) return null;
    // Kept on the piece once read ("fit": a first version, without the garment's colours, is not reused).
    const guard = (p.guard ?? {}) as { fit?: Extent | null } & Record<string, unknown>;
    if (guard.fit !== undefined) return guard.fit;
    const source = await this.twins.renderSource(p.userId, 2);
    // Made on an older twin: the pictures no longer line up, so lengths fall back to usual ones.
    // (The piece keeps the key the own module made: "<twin>:v<version>", or "persona-2:v<n>".)
    const key = source.onTwin ? `${source.twinKey}:v${source.version}` : `persona-2:v${source.version}`;
    if (p.twinKey && p.twinKey !== key) return null;
    const [tryon, garment] = await Promise.all([this.storage.read(p.outputPath), this.storage.read(p.cutoutPath)]);
    const r = await this.ai.post<{ extent: Extent | null }>("/v1/garment/extent", { tryon_b64: tryon.toString("base64"), base_b64: source.image.toString("base64"), garment_b64: garment.toString("base64") }).catch((e: Error) => {
      this.log.warn(`extent ${p.id}: ${e.message}`);
      return null;
    });
    if (!r) return null;
    await this.prisma.ownPiece.update({ where: { id: p.id }, data: { guard: { ...guard, fit: r.extent } as Prisma.InputJsonValue } });
    return r.extent;
  }

  async spec(userId: string, pieceId: string) {
    const p = await this.piece(userId, pieceId);
    const m = await this.measurements.view(userId);
    const body = m.profile ?? m.prefill ?? {};
    const spec = sewSpec(p.category, body, m.profile ? "MEASURED" : "TWIN", m.size, await this.extent(p));
    return {
      piece: { id: p.id, title: p.title, category: p.category, cutout: this.storage.sign(p.cutoutPath, "look"), image: p.status === "DELIVERED" && p.outputPath ? this.storage.sign(p.outputPath, "look") : null },
      ...spec,
      basis: m.profile ? "MEASURED" : m.prefill ? "TWIN" : "NONE",
      tailors: await this.own.tailors(),
    };
  }

  async send(userId: string, body: unknown) {
    const req = parse(Send, body);
    const p = await this.piece(userId, req.pieceId);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    const page = req.pageId ? await this.prisma.page.findFirst({ where: { id: req.pageId, status: "PUBLISHED" }, select: { id: true, name: true, whatsapp: true } }) : null;
    if (req.pageId && !page) throw new NotFoundException("That tailor is not on Nyambika any more");
    const row = await this.prisma.sewRequest.create({
      data: {
        userId,
        ownPieceId: p.id,
        token: randomBytes(12).toString("base64url"),
        toName: page?.name ?? req.toName ?? null,
        pageId: page?.id ?? null,
        spec: { size: req.size ?? null, rows: req.rows } as Prisma.InputJsonValue,
        note: req.note || null,
        sharePreview: req.sharePreview && p.status === "DELIVERED",
        sharePhone: req.sharePhone,
        expiresAt: new Date(Date.now() + DAYS * 86400_000),
      },
    });
    const link = `${config.webUrl}/sew/${row.token}`;
    const text = sewMessage(user.name?.split(" ")[0] ?? "A Nyambika customer", p.title, req.size ?? null, link);
    // A Nyambika tailor hears at once; anyone else gets it from the sender, on WhatsApp or as a link.
    if (page?.whatsapp) await this.messaging.send("WHATSAPP", page.whatsapp, "sew_request", text, row.id).catch((e: Error) => this.log.warn(e.message));
    return { id: row.id, link, text, toName: row.toName, notified: Boolean(page?.whatsapp) };
  }

  async mine(userId: string) {
    const rows = await this.prisma.sewRequest.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 });
    const pieces = await this.prisma.ownPiece.findMany({ where: { id: { in: rows.map((r) => r.ownPieceId) } } });
    return rows.map((r) => {
      const p = pieces.find((x) => x.id === r.ownPieceId);
      return {
        id: r.id,
        title: p?.title ?? "Garment",
        cutout: p ? this.storage.sign(p.cutoutPath, "look") : null,
        toName: r.toName,
        link: `${config.webUrl}/sew/${r.token}`,
        openedAt: r.openedAt,
        live: !r.revokedAt && r.expiresAt > new Date(),
        createdAt: r.createdAt,
      };
    });
  }

  async revoke(userId: string, id: string) {
    const r = await this.prisma.sewRequest.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw new NotFoundException();
    return { ok: true };
  }

  /** The tailor's view: only what the sender chose to share. */
  async open(token: string) {
    const r = await this.prisma.sewRequest.findUnique({ where: { token } });
    if (!r || r.revokedAt || r.expiresAt < new Date()) throw new NotFoundException({ message: "This request was taken back or has ended.", code: "SEW_GONE" });
    const [p, user] = await Promise.all([
      this.prisma.ownPiece.findUnique({ where: { id: r.ownPieceId } }),
      this.prisma.user.findUnique({ where: { id: r.userId }, select: { name: true, phone: true } }),
    ]);
    if (!p || !user) throw new NotFoundException({ message: "This request has ended.", code: "SEW_GONE" });
    if (!r.openedAt) await this.prisma.sewRequest.update({ where: { id: r.id }, data: { openedAt: new Date() } });
    const spec = r.spec as unknown as { size: string | null; rows: Row[] };
    return {
      from: user.name?.split(" ")[0] ?? null,
      phone: r.sharePhone ? user.phone : null,
      title: p.title,
      category: p.category,
      garment: this.storage.sign(p.cutoutPath, "look"),
      preview: r.sharePreview && p.outputPath ? this.storage.sign(p.outputPath, "look") : null,
      size: spec.size,
      rows: spec.rows,
      note: r.note,
      sentAt: r.createdAt,
    };
  }
}

@Controller("sew")
export class SewController {
  constructor(private sew: SewService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.sew.mine(user.id);
  }

  @Get("spec/:pieceId")
  spec(@CurrentUser() user: AuthUser, @Param("pieceId") id: string) {
    return this.sew.spec(user.id, id);
  }

  @Post()
  send(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.sew.send(user.id, body);
  }

  @Delete(":id")
  revoke(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.sew.revoke(user.id, id);
  }

  @Public()
  @Get("r/:token")
  open(@Param("token") token: string) {
    return this.sew.open(token);
  }
}

@Module({
  imports: [TwinModule, TailorModule, OwnModule],
  controllers: [SewController],
  providers: [SewService],
})
export class SewModule {}
