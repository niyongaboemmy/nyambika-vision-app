import { Controller, ForbiddenException, Get, Module, NotFoundException, Param, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { extname } from "node:path";
import sharp from "sharp";
import { Public } from "../../common/auth";
import { StorageService } from "../../common/storage.service";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".glb": "model/gltf-binary" };

@Controller()
export class FilesController {
  constructor(private storage: StorageService) {}

  /** Public, member-owned catalogue media. */
  @Public()
  @Get("files/public/*path")
  async publicFile(@Param("path") path: string | string[], @Res() res: Response) {
    const rel = `public/${Array.isArray(path) ? path.join("/") : path}`;
    try {
      const data = await this.storage.read(rel);
      res.setHeader("content-type", TYPES[extname(rel)] ?? "application/octet-stream");
      res.setHeader("cache-control", "public, max-age=86400");
      res.send(data);
    } catch {
      throw new NotFoundException();
    }
  }

  /** Private looks / twins via short-lived signed URL only. Never cached by shared caches. */
  @Public()
  @Get("private/:kind")
  async privateFile(
    @Param("kind") kind: string,
    @Query("p") p: string,
    @Query("exp") exp: string,
    @Query("sig") sig: string,
    @Query("size") size: string | undefined,
    @Res() res: Response,
  ) {
    if (!p || !this.storage.verify(kind, p, exp, sig)) throw new ForbiddenException("Link expired");
    try {
      const data = await this.storage.read(p);
      const thumb = size === "thumb"; // lists of looks: about 15 KB instead of 700
      res.setHeader("content-type", thumb ? "image/webp" : "image/png");
      res.setHeader("cache-control", "private, max-age=300");
      res.send(thumb ? await sharp(data).resize({ width: 360, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer() : data);
    } catch {
      throw new NotFoundException();
    }
  }
}

@Module({ controllers: [FilesController] })
export class FilesModule {}
