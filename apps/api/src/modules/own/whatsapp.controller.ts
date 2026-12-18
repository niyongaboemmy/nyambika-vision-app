import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, HttpCode, Logger, Post, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import { AuthUser, CurrentUser, Public } from "../../common/auth";
import { MessagingService } from "../../common/messaging.service";
import { PrismaService } from "../../common/prisma.service";
import { config } from "../../config";
import { TwinService } from "../twin/twin.module";
import { OwnService } from "./own.module";

/** The parts of a WhatsApp Cloud API webhook we read. `data_b64` is the development stand-in's inline photo. */
interface Inbound {
  entry?: { changes?: { value?: { messages?: { from: string; id: string; type: string; text?: { body: string }; image?: { id?: string; data_b64?: string } }[] } }[] }[];
}

const HELP = "Send me a photo of any clothes: a friend's outfit, a seller's picture, a screenshot. I'll send back a picture of you wearing it.";

/**
 * Try-on on WhatsApp. A photo sent to Nyambika's number goes through Snap anything for the account with that phone
 * number; the look comes back in the chat when it is ready (OwnService.after), with links to buy one like it or have
 * it made. Replies go through MessagingService (the outbox in development, the Cloud API adapter in production).
 */
@Controller("whatsapp")
export class WhatsAppController {
  private log = new Logger("WhatsApp");

  constructor(private own: OwnService, private prisma: PrismaService, private messaging: MessagingService, private twins: TwinService) {}

  /** Meta's subscription check. */
  @Public()
  @Get("webhook")
  verify(@Query("hub.mode") mode: string, @Query("hub.verify_token") token: string, @Query("hub.challenge") challenge: string) {
    if (mode !== "subscribe" || !config.whatsapp.verifyToken || token !== config.whatsapp.verifyToken) throw new ForbiddenException();
    return challenge;
  }

  @Public()
  @Post("webhook")
  @HttpCode(200)
  async inbound(@Req() req: Request & { rawBody?: Buffer }, @Headers("x-hub-signature-256") signature: string | undefined, @Body() body: Inbound) {
    if (config.whatsapp.appSecret) {
      const want = Buffer.from(`sha256=${createHmac("sha256", config.whatsapp.appSecret).update(req.rawBody ?? Buffer.alloc(0)).digest("hex")}`);
      const got = Buffer.from(signature ?? "");
      if (got.length !== want.length || !timingSafeEqual(got, want)) throw new ForbiddenException("Bad signature");
    } else if (!config.whatsapp.devInline) {
      throw new ForbiddenException("WhatsApp is not set up");
    }
    // Answer Meta at once; the work goes on after (a try-on takes longer than its webhook timeout).
    for (const m of body.entry?.flatMap((e) => e.changes?.flatMap((c) => c.value?.messages ?? []) ?? []) ?? []) {
      void this.handle(m).catch((e: Error) => this.log.warn(`message ${m.id}: ${e.message}`));
    }
    return { ok: true };
  }

  private async handle(m: NonNullable<NonNullable<NonNullable<NonNullable<Inbound["entry"]>[number]["changes"]>[number]["value"]>["messages"]>[number]) {
    const phone = `+${m.from.replace(/\D/g, "")}`;
    // Kept like replies (the outbox), so the conversation can be read back; a photo is noted, never stored here.
    await this.prisma.notification.create({ data: { channel: "WHATSAPP_IN", to: "nyambika", template: m.type, body: m.type === "image" ? "[photo]" : (m.text?.body ?? "").slice(0, 500), refId: phone } });
    const user = await this.prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (!user) return this.messaging.send("WHATSAPP", phone, "own_join", `Join Nyambika with this number to see clothes on you: ${config.webUrl}/signin?next=/mirror`);
    if (m.type !== "image") return this.messaging.send("WHATSAPP", phone, "own_help", HELP);
    if (!(await this.twins.current(user.id))) return this.messaging.send("WHATSAPP", phone, "own_twin", `First make your twin (one minute), then send the photo again: ${config.webUrl}/mirror`);
    const photo = await this.media(m.image ?? {});
    await this.messaging.send("WHATSAPP", phone, "own_working", "Got it. Dressing your twin, it takes a moment.");
    try {
      await this.own.snap(user.id, photo, "WHATSAPP");
    } catch (e) {
      await this.messaging.send("WHATSAPP", phone, "own_none", (e as Error).message || "I couldn't read that photo. Try another one.");
    }
  }

  /** The photo: inline from the development stand-in, else downloaded from Meta with the business token. */
  private async media(image: { id?: string; data_b64?: string }): Promise<Buffer> {
    if (image.data_b64 && config.whatsapp.devInline) return Buffer.from(image.data_b64, "base64");
    if (!image.id || !config.whatsapp.token) throw new BadRequestException("No photo");
    const auth = { authorization: `Bearer ${config.whatsapp.token}` };
    const meta = (await (await fetch(`${config.whatsapp.graph}/${encodeURIComponent(image.id)}`, { headers: auth })).json()) as { url?: string };
    if (!meta.url) throw new BadRequestException("Photo not found");
    return Buffer.from(await (await fetch(meta.url, { headers: auth })).arrayBuffer());
  }

  /** Development only: the conversation with Nyambika's number, for the stand-in chat page. */
  @Get("dev/thread")
  async thread(@CurrentUser() user: AuthUser) {
    if (!config.whatsapp.devInline) throw new ForbiddenException();
    const { phone } = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true } });
    const rows = await this.prisma.notification.findMany({
      where: { OR: [{ channel: "WHATSAPP", to: phone ?? "-" , template: { startsWith: "own_" } }, { channel: "WHATSAPP_IN", refId: phone ?? "-" }] },
      orderBy: { createdAt: "asc" },
      take: 100,
    });
    return { phone, messages: rows.map((r) => ({ id: r.id, from: r.channel === "WHATSAPP_IN" ? "me" : "nyambika", body: r.body, at: r.createdAt })) };
  }
}
