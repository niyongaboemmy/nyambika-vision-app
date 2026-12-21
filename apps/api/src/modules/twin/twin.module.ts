import "multer";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Post,
  UploadedFiles,
  UseInterceptors,
} from "@nestjs/common";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { AiClient } from "../../common/ai.client";
import { AuthUser, CurrentUser } from "../../common/auth";
import { ConsentService } from "../../common/consent.service";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { parse } from "../../common/zod";
import { serverEvent } from "../pilot/pilot.service";
import { withOutline, withoutOutline } from "./outline";
import { inStudio } from "./studio";
import { clampPersona, personaSet } from "./personas";

type Upload = { file?: Express.Multer.File[]; outline?: Express.Multer.File[] };
const PhotoUpload = () =>
  FileFieldsInterceptor([{ name: "file", maxCount: 1 }, { name: "outline", maxCount: 1 }], { limits: { fileSize: 10 * 1024 * 1024 } });

interface TwinCheck {
  ok: boolean;
  checks: Record<string, { pass: boolean; note: string }>;
  /** Null when the arms hide the torso: no size rather than a wrong one. */
  estimated_size: string | null;
  height_ratio: number;
}

/** Default synthetic persona count; the live count comes from storage/personas/manifest.json (personas.ts). */
export const PERSONA_COUNT = 5;

/** Persistent photo twin (CR-02, US-06.1). Bytes are AES-256-GCM encrypted; never exposed to makers. */
@Injectable()
export class TwinService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private ai: AiClient,
    private consent: ConsentService,
  ) {}

  current(userId: string) {
    return this.prisma.twin.findFirst({ where: { userId, deletedAt: null }, orderBy: { createdAt: "desc" } });
  }

  /** Image used for rendering: the user's twin, or a synthetic AI model when there is none. */
  async renderSource(userId: string, persona = 2): Promise<{ image: Buffer; twinKey: string; version: number; onTwin: boolean }> {
    const twin = await this.current(userId);
    if (twin) {
      return { image: await this.storage.readEncrypted(twin.encPath, twin.iv, twin.authTag), twinKey: twin.id, version: twin.version, onTwin: true };
    }
    return { image: await this.persona(persona), twinKey: `persona-${persona}`, version: this.personaVersion(), onTwin: false };
  }

  persona(n: number) {
    const i = clampPersona(n, personaSet(this.storage.root).count);
    return readFile(join(this.storage.root, "personas", `persona-${i}.png`));
  }

  /** Bumped by the seed when the persona PNGs are swapped, so cached persona try-ons are not reused. */
  personaVersion() {
    return personaSet(this.storage.root).version;
  }

  /** A clean outline from the gateway; undefined when it has no cut-out model or is busy failing. */
  private async outline(photo: Buffer): Promise<Buffer | undefined> {
    const upright = await sharp(photo).rotate().removeAlpha().png().toBuffer();
    const r = await this.ai.post<{ mask_b64: string | null }>("/v1/person/cutout", { image_b64: upright.toString("base64") }).catch(() => null);
    return r?.mask_b64 ? Buffer.from(r.mask_b64, "base64") : undefined;
  }

  check(image: Buffer) {
    return this.ai.post<TwinCheck>("/v1/twin/check", { image_b64: image.toString("base64") });
  }

  /**
   * A person photo made ready to try clothes on, as a twin's is: cut out, stood in the studio and checked. Nothing is
   * stored (the try-on studio keeps it only when asked).
   */
  async prepare(photo: Buffer) {
    const cut = await withOutline(photo, await this.outline(photo));
    const image = (cut.mime ? await inStudio(cut.image) : null) ?? cut.image;
    return { image, check: await this.check(image) };
  }

  async create(userId: string, photo: Buffer, type: string, locale: string, outline?: Buffer, virtual = false) {
    const cut = await withOutline(photo, virtual ? outline : ((await this.outline(photo)) ?? outline));
    const studio = cut.mime ? await inStudio(cut.image) : null;
    if (virtual && !studio) throw new BadRequestException("This person could not be drawn");
    const { image, mime = type } = studio ? { image: studio, mime: "image/png" } : cut;
    const kind = virtual ? "VIRTUAL" : studio ? "STUDIO" : "PHOTO";
    const check = await this.check(image);
    if (!check.ok) {
      const failed = Object.values(check.checks).filter((c) => !c.pass).map((c) => c.note);
      throw new BadRequestException({ message: "Let's retake that photo", checks: check.checks, failed });
    }
    const consent = await this.consent.record(userId, "TWIN_PROCESSING", true, locale);
    await this.consent.record(userId, "TRYON_GENERATION", true, locale);
    const previous = await this.current(userId);
    const version = (previous?.version ?? 0) + 1;
    const encPath = `private/twins/${userId}/v${version}.enc`;
    const { iv, authTag } = await this.storage.putEncrypted(encPath, image);
    if (previous) await this.purge(previous.id);
    const twin = await this.prisma.twin.create({
      data: { userId, version, encPath, iv, authTag, mime, kind, size: check.estimated_size, checks: check.checks, consentId: consent.id },
    });
    await serverEvent(this.prisma, "twin_created", userId, { count: version });
    return twin;
  }

  /** Same person, same consent, new surroundings. Nothing is removed unless the new picture is good. */
  async toStudio(old: { id: string; userId: string; version: number; size: string | null; consentId: string }, photo: Buffer) {
    const cut = await withOutline(await withoutOutline(photo), await this.outline(photo));
    const image = cut.mime ? await inStudio(cut.image) : null;
    const check = image && (await this.check(image));
    if (!image || !check?.ok) return null;
    const version = old.version + 1;
    const encPath = `private/twins/${old.userId}/v${version}.enc`;
    const { iv, authTag } = await this.storage.putEncrypted(encPath, image);
    await this.purge(old.id);
    return this.prisma.twin.create({ data: { userId: old.userId, version, encPath, iv, authTag, mime: "image/png", kind: "STUDIO", size: old.size ?? check.estimated_size, checks: check.checks, consentId: old.consentId } });
  }

  /** Remove twin bytes and every look rendered from it (storage + DB). */
  async purge(twinId: string) {
    const twin = await this.prisma.twin.findUnique({ where: { id: twinId } });
    if (!twin) return 0;
    await this.storage.remove(twin.encPath);
    const gens = await this.prisma.generation.findMany({ where: { userId: twin.userId, twinVersion: twin.version, cacheKey: { contains: twin.id } } });
    for (const g of gens) if (g.outputPath) await this.storage.remove(g.outputPath);
    await this.prisma.generation.deleteMany({ where: { id: { in: gens.map((g) => g.id) } } });
    await this.prisma.twin.update({ where: { id: twinId }, data: { deletedAt: new Date(), encPath: "" } });
    return gens.length;
  }
}

@Controller("twin")
export class TwinController {
  constructor(
    private twins: TwinService,
    private storage: StorageService,
    private consent: ConsentService,
    private prisma: PrismaService,
  ) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    const t = await this.twins.current(user.id);
    if (!t) return { twin: null };
    // Decrypt into a short-lived private copy only for the owner to preview.
    const previewPath = `private/twin-previews/${user.id}.png`;
    await this.storage.put(previewPath, await withoutOutline(await this.storage.readEncrypted(t.encPath, t.iv, t.authTag)));
    return {
      twin: { id: t.id, kind: t.kind, version: t.version, size: t.size, createdAt: t.createdAt, checks: t.checks, preview: this.storage.sign(previewPath, "twin") },
    };
  }

  /** Pre-flight capture checks; nothing is stored. */
  @Post("check")
  @UseInterceptors(PhotoUpload())
  async check(@UploadedFiles() up?: Upload) {
    const file = up?.file?.[0];
    if (!file) throw new BadRequestException("Attach a photo");
    return this.twins.check((await withOutline(file.buffer, up?.outline?.[0]?.buffer)).image);
  }

  @Post()
  @UseInterceptors(PhotoUpload())
  async create(@CurrentUser() user: AuthUser, @Body() body: { consent?: string; locale?: string; virtual?: string }, @UploadedFiles() up?: Upload) {
    const file = up?.file?.[0];
    if (body.consent !== "true") throw new BadRequestException("Your explicit consent is needed to create a twin");
    if (!file || !/^image\/(png|jpe?g|webp)$/.test(file.mimetype)) throw new BadRequestException("Attach a PNG or JPEG photo");
    const t = await this.twins.create(user.id, file.buffer, file.mimetype, body.locale ?? "en", up?.outline?.[0]?.buffer, body.virtual === "true");
    return { id: t.id, version: t.version, size: t.size };
  }

  /** A twin from before the studio, made again from its own photo. Its looks go with the old picture. */
  @Post("studio")
  async studio(@CurrentUser() user: AuthUser) {
    const t = await this.twins.current(user.id);
    if (!t) throw new NotFoundException("No twin yet");
    if (t.kind !== "PHOTO") return { id: t.id, version: t.version, size: t.size };
    const photo = await this.storage.readEncrypted(t.encPath, t.iv, t.authTag);
    const made = await this.twins.toStudio(t, photo);
    if (!made) throw new BadRequestException("This photo can't be cut out cleanly. Take a new one.");
    return { id: made.id, version: made.version, size: made.size };
  }

  /** Synthetic persona twin for testing without a real person (plan §4.6). */
  @Post("persona")
  async persona(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const { persona, consent, locale } = parse(z.object({ persona: z.number().int().min(1).max(5), consent: z.literal(true), locale: z.string().default("en") }), body);
    void consent;
    const t = await this.twins.create(user.id, await this.twins.persona(persona), "image/png", locale);
    return { id: t.id, version: t.version, size: t.size };
  }

  @Delete()
  async remove(@CurrentUser() user: AuthUser) {
    const t = await this.twins.current(user.id);
    if (!t) throw new NotFoundException("No twin to delete");
    const looks = await this.twins.purge(t.id);
    await this.storage.remove(`private/twin-previews/${user.id}.png`);
    const locale = (await this.prisma.user.findUnique({ where: { id: user.id } }))?.locale ?? "en";
    await this.consent.record(user.id, "TWIN_PROCESSING", false, locale);
    return { deleted: true, looksRemoved: looks };
  }
}

@Module({ controllers: [TwinController], providers: [TwinService], exports: [TwinService] })
export class TwinModule {}
