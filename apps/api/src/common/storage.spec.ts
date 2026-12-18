import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { StorageService } from "./storage.service";

describe("StorageService.put", () => {
  let root: string;
  let storage: StorageService;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "nyambika-storage-"));
    storage = new StorageService();
    Object.assign(storage, { root });
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  // The twin preview is rewritten on every GET /twin while the browser may still be downloading it.
  it("never exposes a half-written file to a concurrent read", async () => {
    const rel = "private/twin-previews/u.png";
    const data = randomBytes(1_500_000);
    await storage.put(rel, data);
    for (let i = 0; i < 60; i++) {
      const [, a, b] = await Promise.all([storage.put(rel, data), storage.read(rel), storage.read(rel)]);
      expect([a.length, b.length]).toEqual([data.length, data.length]);
    }
    expect(await readdir(join(root, "private/twin-previews"))).toEqual(["u.png"]);
  });
});
