import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, Patch, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AuthUser, CurrentUser } from "../../common/auth";
import { MessagingService } from "../../common/messaging.service";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { parse } from "../../common/zod";
import { config } from "../../config";
import { OwnModule } from "../own/own.wiring";
import { OwnService } from "../own/own.module";
import { CustomOrdersService } from "../tailor/custom-orders";
import { MeasurementsService } from "../tailor/measurements";
import { TailorModule } from "../tailor/tailor.module";

/**
 * Dress the family (Wave 3): for a ceremony, one person picks a fabric. Each person they invite sees it on their own
 * twin, in the cuts for them, and picks one; the host sends one order to a tailor with everyone's choice and size.
 * Each member decides whether the group sees their look and whether the tailor gets their measurements.
 */
const Create = z.object({
  title: z.string().trim().min(2).max(60),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** A fabric already brought ("Fabric" in Bring your own): its batch. */
  batchId: z.string().optional(),
});
const Join = z.object({ showLook: z.boolean().default(true), shareSizes: z.boolean().default(false) });
const Me = z.object({ pieceId: z.string().optional(), showLook: z.boolean().optional(), shareSizes: z.boolean().optional() });
const Order = z.object({ pageId: z.string(), serviceId: z.string(), note: z.string().max(400).default("") });

const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] || "Someone";

@Injectable()
export class FamilyService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private own: OwnService,
    private sizes: MeasurementsService,
    private orders: CustomOrdersService,
    private messaging: MessagingService,
  ) {}

  async create(hostId: string, body: unknown, photo?: Buffer) {
    const req = parse(Create, body);
    let fabric: Buffer;
    let batchId: string;
    if (req.batchId) {
      const p = await this.prisma.ownPiece.findFirst({ where: { userId: hostId, batchId: req.batchId, fabricPath: { not: null } } });
      if (!p?.fabricPath) throw new NotFoundException("That fabric isn't yours");
      fabric = await this.storage.read(p.fabricPath);
      batchId = req.batchId;
    } else {
      if (!photo) throw new BadRequestException("Add a photo of the fabric");
      fabric = photo;
      batchId = (await this.own.fabric(hostId, photo, "FAMILY")).batchId;
    }
    const fabricPath = await this.storage.put(`private/family/${randomBytes(8).toString("hex")}.jpg`, fabric);
    const lead = await this.prisma.ownPiece.findFirst({ where: { userId: hostId, batchId }, orderBy: { createdAt: "asc" } });
    const host = await this.prisma.user.findUniqueOrThrow({ where: { id: hostId }, select: { name: true } });
    const g = await this.prisma.familyGroup.create({
      data: {
        hostId, title: req.title, date: req.date ? new Date(`${req.date}T12:00:00Z`) : null, fabricPath, colourHex: lead?.colourHex ?? "#808080", token: randomBytes(9).toString("base64url"),
        members: { create: { userId: hostId, name: firstName(host.name), batchId, pieceId: lead?.id, showLook: true } },
      },
    });
    return this.view(g.id, hostId);
  }

  async mine(userId: string) {
    const rows = await this.prisma.familyGroup.findMany({ where: { members: { some: { userId } } }, include: { members: true }, orderBy: { createdAt: "desc" } });
    return rows.map((g) => ({ id: g.id, title: g.title, date: g.date, host: g.hostId === userId, members: g.members.length, fabric: this.storage.sign(g.fabricPath, "look") }));
  }

  /** For someone opening the invitation: what it is and who asks, before they join. */
  async invitation(token: string, userId: string) {
    const g = await this.prisma.familyGroup.findUnique({ where: { token }, include: { members: true } });
    if (!g) throw new NotFoundException({ message: "This invitation has ended.", code: "FAMILY_GONE" });
    const host = await this.prisma.user.findUniqueOrThrow({ where: { id: g.hostId }, select: { name: true } });
    const me = g.members.find((m) => m.userId === userId);
    return { id: g.id, title: g.title, date: g.date, host: firstName(host.name), members: g.members.length, fabric: this.storage.sign(g.fabricPath, "look"), joined: Boolean(me) };
  }

  /** Join: the fabric cut in the styles for them, each on their own twin. */
  async join(token: string, userId: string, body: unknown) {
    const req = parse(Join, body);
    const g = await this.prisma.familyGroup.findUnique({ where: { token }, include: { members: true } });
    if (!g) throw new NotFoundException({ message: "This invitation has ended.", code: "FAMILY_GONE" });
    if (g.members.some((m) => m.userId === userId)) return this.view(g.id, userId);
    if (g.members.length >= 30) throw new BadRequestException("This group is full (30 people).");
    if (!(await this.prisma.twin.findFirst({ where: { userId, deletedAt: null } }))) throw new BadRequestException({ message: "Make your twin first, then open the invitation again.", code: "NO_TWIN" });
    const fabric = await this.storage.read(g.fabricPath);
    const { batchId, pieces } = await this.own.fabric(userId, fabric, "FAMILY");
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    await this.prisma.familyMember.create({ data: { groupId: g.id, userId, name: firstName(user.name), batchId, pieceId: pieces[0]?.id, showLook: req.showLook, shareSizes: req.shareSizes } });
    // "Join and see it on me": the first style goes on their twin straight away (they can pick another).
    if (pieces[0]) await this.own.render(userId, pieces[0].id).catch(() => undefined);
    const host = await this.prisma.user.findUniqueOrThrow({ where: { id: g.hostId }, select: { phone: true } });
    await this.messaging.send("WHATSAPP", host.phone, "family_joined", `${firstName(user.name)} joined "${g.title}". ${config.webUrl}/family/${g.id}`, g.id).catch(() => undefined);
    return this.view(g.id, userId);
  }

  async me(groupId: string, userId: string, body: unknown) {
    const req = parse(Me, body);
    const m = await this.prisma.familyMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
    if (!m) throw new NotFoundException();
    if (req.pieceId && !(await this.prisma.ownPiece.findFirst({ where: { id: req.pieceId, userId, batchId: m.batchId ?? "-" } }))) throw new BadRequestException("Pick one of your styles");
    await this.prisma.familyMember.update({ where: { id: m.id }, data: req });
    return this.view(groupId, userId);
  }

  /** The size a member wears in their chosen style, from their measurements (or their twin). */
  private async sizeOf(userId: string, styleTitle: string) {
    const template = await this.prisma.product.findFirst({ where: { title: styleTitle === "Top and skirt" ? "Plain cotton tee" : styleTitle === "A-line dress" ? "Ineza A-line dress" : styleTitle === "Shirt" ? "Point-collar office shirt" : "Plain cotton tee" }, select: { id: true } });
    if (!template) return null;
    const r = await this.sizes.recommend(userId, template.id).catch(() => null);
    return ((r?.recommendation ?? null) as { size?: string } | null)?.size ?? null;
  }

  async view(groupId: string, userId: string) {
    const g = await this.prisma.familyGroup.findUnique({ where: { id: groupId }, include: { members: { orderBy: { joinedAt: "asc" } } } });
    if (!g || !g.members.some((m) => m.userId === userId)) throw new NotFoundException();
    const pieces = await this.prisma.ownPiece.findMany({ where: { id: { in: g.members.flatMap((m) => (m.pieceId ? [m.pieceId] : [])) } } });
    const host = g.hostId === userId;
    const members = await Promise.all(
      g.members.map(async (m) => {
        const p = pieces.find((x) => x.id === m.pieceId);
        const mine = m.userId === userId;
        const visible = mine || m.showLook;
        return {
          id: m.id,
          name: m.name,
          me: mine,
          host: m.userId === g.hostId,
          style: p?.title ?? null,
          status: p?.status ?? null,
          image: visible && p?.outputPath ? this.storage.sign(p.outputPath, "look") : null,
          cutout: p ? this.storage.sign(p.cutoutPath, "look") : null,
          showLook: m.showLook,
          shareSizes: m.shareSizes,
          // Sizes only with the member's say-so (and always their own).
          size: (mine || m.shareSizes) && p ? m.size ?? (await this.sizeOf(m.userId, p.title)) : null,
        };
      }),
    );
    const me = g.members.find((m) => m.userId === userId)!;
    return {
      id: g.id,
      title: g.title,
      date: g.date,
      host,
      link: `${config.webUrl}/f/${g.token}`,
      fabric: this.storage.sign(g.fabricPath, "look"),
      colourHex: g.colourHex,
      members,
      me: { batchId: me.batchId, pieceId: me.pieceId, showLook: me.showLook, shareSizes: me.shareSizes },
      ordered: g.orderId ? await this.prisma.customOrder.findUnique({ where: { id: g.orderId }, select: { code: true, status: true } }) : null,
      tailors: host ? await this.own.tailors() : [],
    };
  }

  /** One order for everyone: the host's look as the picture, each member's style and size in the order. */
  async order(groupId: string, hostId: string, body: unknown) {
    const req = parse(Order, body);
    const g = await this.prisma.familyGroup.findUnique({ where: { id: groupId }, include: { members: true } });
    if (!g) throw new NotFoundException();
    if (g.hostId !== hostId) throw new ForbiddenException("Only the person who started the group sends the order");
    if (g.orderId) throw new BadRequestException("The order was sent already");
    const view = await this.view(groupId, hostId);
    const people = view.members.filter((m) => m.style).map((m) => ({ name: m.name, style: m.style, size: m.size ?? "to measure" }));
    const lead = g.members.find((m) => m.userId === hostId)!;
    const host = await this.prisma.ownPiece.findUnique({ where: { id: lead.pieceId ?? "-" } });
    const lines = people.map((p) => `· ${p.name}: ${p.style}, ${p.size}`).join("\n");
    const co = (await this.orders.request(hostId, {
      pageId: req.pageId,
      serviceId: req.serviceId,
      ownPieceId: host?.id,
      sharePreview: Boolean(host?.outputPath),
      note: `${g.title}${g.date ? ` · ${g.date.toISOString().slice(0, 10)}` : ""} · ${people.length} people\n${lines}${req.note ? `\n${req.note}` : ""}`.slice(0, 500),
    })) as { id: string; code: string };
    const row = await this.prisma.customOrder.findUniqueOrThrow({ where: { id: co.id } });
    await this.prisma.customOrder.update({ where: { id: co.id }, data: { spec: { ...(row.spec as object), family: { groupId, people } } } });
    await this.prisma.familyGroup.update({ where: { id: groupId }, data: { orderId: co.id } });
    return this.view(groupId, hostId);
  }
}

@Controller("family")
export class FamilyController {
  constructor(private family: FamilyService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.family.mine(user.id);
  }

  @Post()
  @UseInterceptors(FileInterceptor("photo", { limits: { fileSize: 10 * 1024 * 1024 } }))
  create(@CurrentUser() user: AuthUser, @Body() body: Record<string, string>, @UploadedFile() photo?: Express.Multer.File) {
    return this.family.create(user.id, body, photo?.buffer);
  }

  @Get("invite/:token")
  invitation(@CurrentUser() user: AuthUser, @Param("token") token: string) {
    return this.family.invitation(token, user.id);
  }

  @Post("invite/:token")
  join(@CurrentUser() user: AuthUser, @Param("token") token: string, @Body() body: unknown) {
    return this.family.join(token, user.id, body);
  }

  @Get(":id")
  view(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.family.view(id, user.id);
  }

  @Patch(":id/me")
  me(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.family.me(id, user.id, body);
  }

  @Post(":id/order")
  order(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.family.order(id, user.id, body);
  }
}

@Module({ imports: [OwnModule, TailorModule], controllers: [FamilyController], providers: [FamilyService] })
export class FamilyModule {}
