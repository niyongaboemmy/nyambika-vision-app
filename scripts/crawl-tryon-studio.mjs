// The try-on studio (/tryon), on the test account: a garment photo on a photo of a person (a fictional AI adult from
// storage/personas, not kept), then a shop piece on MyTwin; before/after, save, share (opened signed out), download,
// history; the person photo is gone afterwards; the same request is handed back, not made again. Then the desktop
// workspace and a 360 px phone.
// Run: BASE_URL=http://localhost:3002 API_URL=http://localhost:4000 PHONE=… node scripts/crawl-tryon-studio.mjs <outDir> <garmentPhoto> <personPhoto>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const { devices } = createRequire(new URL("../apps/web/package.json", import.meta.url))("@playwright/test");
const [out = "/tmp/tryon", garment, person] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { browser, context, page, finish, issues } = await start("tryon-studio", { channel: "chrome" });
let n = 0;
const shot = async (p, label, full = false) => {
  n += 1;
  await p.screenshot({ path: `${out}/t${String(n).padStart(2, "0")}-${label}.png`, fullPage: full, caret: "initial" });
  const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 0) issues.push(`${label}: ${over}px horizontal overflow`);
  console.log(`shot ${label}`);
};
const json = (path, init) => page.evaluate(async ([p, i]) => { const r = await fetch(`/api${p}`, { ...i, headers: { "content-type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => null) }; }, [path, init ?? {}]);
const t0 = Date.now();
const secs = () => Math.round((Date.now() - t0) / 1000);
const LOOK = 15 * 60_000;

await signIn(page, process.env.PHONE ?? "0788300002");
try {
  // ── Entry on MyTwin, then the studio's first screen ──────────────────────
  await page.goto(`${BASE}/mirror/3d`);
  const entry = page.getByRole("link", { name: /^Try-on/ });
  await entry.waitFor({ timeout: 30000 });
  await entry.scrollIntoViewIfNeeded();
  await shot(page, "entry");
  await entry.click();
  await page.waitForURL(/\/tryon$/);
  await page.getByRole("button", { name: "Start a try-on" }).waitFor();
  await page.getByText(/left today/).waitFor();
  await page.waitForTimeout(1200);
  await shot(page, "home");
  const before = (await json("/tryon/studio")).body;
  console.log("studio", JSON.stringify({ left: before.left, cap: before.cap, twin: before.twin.own, person: Boolean(before.person) }));

  // ── Who: a photo of a person, not kept ───────────────────────────────────
  await page.getByRole("button", { name: "Start a try-on" }).click();
  await page.getByRole("button", { name: /MyTwin/ }).first().waitFor();
  await shot(page, "who-twin");
  await page.getByLabel("A photo", { exact: true }).setInputFiles(person);
  await page.getByRole("button", { name: "Continue" }).click({ force: true }); // blocked: the box is not ticked
  await page.getByText("Tick the box to use this photo").waitFor({ timeout: 5000 });
  await page.getByLabel("It's me, or I have their OK").check();
  await page.getByText("Tap to change").waitFor({ timeout: 120000 });
  console.log(`person ready at ${secs()}s`);
  await page.waitForTimeout(2600); // the note goes
  await shot(page, "who-photo");
  await page.getByRole("button", { name: "Continue" }).click();

  // ── What: a garment photo ────────────────────────────────────────────────
  await page.getByLabel("Take or upload a photo").waitFor();
  await shot(page, "what-empty");
  await page.getByLabel("Take or upload a photo").setInputFiles(garment);
  await page.getByRole("button", { name: "Change photo" }).waitFor({ timeout: 120000 });
  console.log(`garment read at ${secs()}s`);
  await shot(page, "what-found");
  await page.getByRole("button", { name: "Try it on" }).click();

  // ── The look on the photo ────────────────────────────────────────────────
  await page.getByText("Putting it on").waitFor({ timeout: 30000 });
  await shot(page, "making");
  const onPhoto = page.locator("#stage img[alt$='On a photo']");
  await onPhoto.waitFor({ timeout: LOOK });
  console.log(`look on photo at ${secs()}s`);
  await page.waitForTimeout(1500);
  await shot(page, "result-photo");
  await page.getByRole("button", { name: "Before" }).click();
  await page.waitForTimeout(400);
  await shot(page, "result-before");
  await page.getByRole("button", { name: "Before" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Saved" }).waitFor();
  await page.getByRole("button", { name: /^Light/ }).click();
  await page.waitForTimeout(900);
  await shot(page, "result-light");
  await page.getByRole("button", { name: /^Light/ }).click();

  let tries = (await json("/tryon/tries")).body;
  const first = tries[0];
  if (first.who !== "PHOTO" || first.status !== "DELIVERED" || !first.saved) issues.push(`first try ${JSON.stringify({ who: first.who, status: first.status, saved: first.saved })}`);
  if (first.before) issues.push("a photo not kept left a 'before' picture");
  const after = (await json("/tryon/studio")).body;
  if (after.left !== before.left - 1) issues.push(`left today ${before.left} -> ${after.left}`);
  // The photo is gone: the same garment on it cannot be asked for again without sending it again.
  const gone = await json("/tryon/tries", { method: "POST", body: JSON.stringify({ who: "PHOTO", personId: "nope", ownPieceId: first.ownPieceId }) });
  if (gone.body?.code !== "PERSON_GONE") issues.push(`person not removed: ${gone.status} ${gone.body?.code}`);
  for (let i = issues.length - 1; i >= 0; i--) if (/status of 400/.test(issues[i])) issues.splice(i, 1); // that refusal, as asked for

  // ── Share: opened signed out; then taken back ────────────────────────────
  const share = (await json(`/tryon/tries/${first.id}/share`, { method: "POST" })).body;
  console.log("share", share.url);
  const guest = await browser.newContext({ ...devices["Pixel 5"], viewport: { width: 360, height: 740 } });
  const gp = await guest.newPage();
  await gp.goto(`${BASE}${new URL(share.url).pathname}`);
  await gp.getByRole("link", { name: "Try clothes on yourself" }).waitFor({ timeout: 30000 });
  await gp.locator("img").first().evaluate((i) => i.complete || new Promise((r) => { i.onload = r; i.onerror = r; }));
  await gp.waitForTimeout(600);
  await shot(gp, "shared");
  const dl = await page.evaluate(async (id) => { const r = await fetch(`/api/tryon/tries/${id}/download`); return { status: r.status, type: r.headers.get("content-type"), size: (await r.blob()).size }; }, first.id);
  console.log("download", JSON.stringify(dl));
  if (dl.status !== 200 || dl.type !== "image/jpeg") issues.push(`download ${JSON.stringify(dl)}`);
  await json(`/tryon/tries/${first.id}/share`, { method: "DELETE" });
  await gp.reload();
  await gp.getByText(/no longer shared|isn't shared/i).waitFor({ timeout: 15000 });
  await shot(gp, "shared-gone");
  await guest.close();

  // ── A shop piece on MyTwin ───────────────────────────────────────────────
  await page.getByRole("button", { name: "Change person" }).click();
  await page.getByRole("button", { name: /MyTwin/ }).first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Shop", exact: true }).click();
  const piece = page.locator("section[aria-labelledby='what-h'] button[aria-pressed]").filter({ hasText: "RWF" }).first();
  await piece.waitFor({ timeout: 30000 });
  await piece.click();
  await page.waitForTimeout(500);
  await shot(page, "what-shop");
  await page.getByRole("button", { name: "Try it on" }).click();
  const onTwin = page.locator("#stage img[alt$='On MyTwin']");
  await onTwin.waitFor({ timeout: LOOK });
  console.log(`look on twin at ${secs()}s`);
  await page.waitForTimeout(1500);
  await shot(page, "result-twin");
  if (!(await page.locator("#stage a", { hasText: "Buy" }).count())) issues.push("no Buy link on a shop piece");
  tries = (await json("/tryon/tries")).body;
  const second = tries.find((x) => x.who === "TWIN" && x.source === "SHOP") ?? tries[0]; // made on an earlier run: handed back, so not the newest
  if (second.who !== "TWIN" || second.source !== "SHOP" || !second.before) issues.push(`second try ${JSON.stringify({ who: second.who, source: second.source, before: Boolean(second.before) })}`);
  // Asked for again: the same one comes back at once.
  const again = await json("/tryon/tries", { method: "POST", body: JSON.stringify({ who: "TWIN", variantId: second.variantId }) });
  if (again.body?.id !== second.id) issues.push("the same try-on was made twice");

  // ── My try-ons on the phone ──────────────────────────────────────────────
  await page.goto(`${BASE}/tryon`);
  await page.getByRole("button", { name: "See all" }).click();
  await page.getByRole("button", { name: "A photo", exact: true }).waitFor();
  await page.waitForTimeout(1200);
  await shot(page, "history");

  // ── The desktop workspace ────────────────────────────────────────────────
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: await context.storageState(), locale: "en-US" });
  const dp = await desk.newPage();
  dp.on("console", (m) => m.type() === "error" && issues.push(`desktop console: ${m.text().slice(0, 160)}`));
  await dp.goto(`${BASE}/tryon`);
  await dp.getByRole("heading", { name: /Who wears it/ }).waitFor({ timeout: 30000 });
  await dp.getByText(/left today/).waitFor();
  await dp.waitForTimeout(1500);
  await shot(dp, "desktop-idle");
  await dp.getByRole("button", { name: "Shop", exact: true }).click();
  await dp.locator("section[aria-labelledby='mine-h'] button[aria-label$='On MyTwin']").first().click();
  await dp.locator("#stage img[alt$='On MyTwin']").waitFor({ timeout: 30000 });
  await dp.waitForTimeout(1500);
  await shot(dp, "desktop-result");
  await shot(dp, "desktop-full", true);
  await desk.close();

  // ── A 360 px phone, in Kinyarwanda ───────────────────────────────────────
  const small = await browser.newContext({ ...devices["Pixel 5"], viewport: { width: 360, height: 740 }, storageState: await context.storageState(), locale: "rw-RW" });
  const sp = await small.newPage();
  await sp.context().addCookies([{ name: "nv-locale", value: "rw", url: BASE }]);
  await sp.goto(`${BASE}/tryon`);
  await sp.locator("main button.grad-cta").first().waitFor({ timeout: 30000 });
  await sp.waitForTimeout(1200);
  await shot(sp, "w360-home");
  await sp.locator("main button.grad-cta").first().click();
  await sp.waitForTimeout(600);
  await shot(sp, "w360-who");
  await small.close();
} catch (e) {
  issues.push(`failed: ${e.message.split("\n")[0]}`);
  await shot(page, "failure");
}
console.log(`total ${secs()}s`);
await finish();
