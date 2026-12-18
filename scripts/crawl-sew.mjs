// Have it sewn, on the test account: a photo of a garment from outside goes on the twin, the measurements to sew it
// are worked out (lengths read from the try-on), it is sent to any tailor as a private link and to a Nyambika tailor;
// the tailor opens it signed out; the sender sees it opened and takes it back.
// Run: BASE_URL=http://localhost:3002 API_URL=http://localhost:4000 node scripts/crawl-sew.mjs <outDir> <garmentPhoto>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const { devices } = createRequire(new URL("../apps/web/package.json", import.meta.url))("@playwright/test");
const [out = "/tmp/sew", photo] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { browser, page, finish, issues } = await start("sew", { channel: "chrome" });
let n = 0;
const shot = async (p, label, full = false) => {
  n += 1;
  await p.screenshot({ path: `${out}/s${String(n).padStart(2, "0")}-${label}.png`, fullPage: full, caret: "initial" });
  const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 0) issues.push(`${label}: ${over}px horizontal overflow`);
  console.log(`shot ${label}`);
};
const json = (path, init) => page.evaluate(async ([p, i]) => { const r = await fetch(`/api${p}`, { ...i, headers: { "content-type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => null) }; }, [path, init ?? {}]);
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));
const t0 = Date.now();
const secs = () => Math.round((Date.now() - t0) / 1000);

await signIn(page, process.env.PHONE ?? "0788254280");
try {
  // ── Entry on MyTwin ──────────────────────────────────────────────────────
  await page.goto(`${BASE}/mirror/3d`);
  const entry = page.getByRole("link", { name: /Have it sewn/ });
  await entry.waitFor({ timeout: 30000 });
  await entry.scrollIntoViewIfNeeded();
  await shot(page, "entry");
  await entry.click();

  // ── Upload ───────────────────────────────────────────────────────────────
  await page.waitForURL(/\/sew$/);
  await page.waitForTimeout(800);
  await shot(page, "sew-start");
  await page.getByLabel("Photo of the garment").setInputFiles(photo);
  await page.waitForURL(/\/own\/[^/?]+/, { timeout: 90000 });
  console.log(`batch ${page.url()} at ${secs()}s`);
  const sheet = page.getByRole("dialog");
  await sheet.getByText(/Your look is being made|Lengths read|Usual lengths/).waitFor({ timeout: 30000 });
  await shot(page, "sheet-while-making");
  await sheet.getByRole("button", { name: /close/i }).first().click().catch(() => page.keyboard.press("Escape"));

  // ── The look on the twin (one try-on queue on this Mac) ──────────────────
  await page.locator("img[alt^='You in']").first().waitFor({ timeout: 15 * 60_000 });
  console.log(`look at ${secs()}s`);
  await page.waitForTimeout(1500);
  await shot(page, "look");

  // ── Measurements read from the try-on ────────────────────────────────────
  await page.getByRole("button", { name: /Have it sewn/ }).click();
  await sheet.getByText("Lengths read from your try-on").waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
  await shot(page, "sheet-measured");
  const pieceId = page.url().match(/\/own\/([^/?#]+)/)?.[1];
  const batch = (await json(`/own/batch/${pieceId}`)).body;
  const piece = batch?.pieces?.find((p) => p.image) ?? batch?.pieces?.[0];
  const spec = (await json(`/sew/spec/${piece.id}`)).body;
  console.log("spec", spec.size, JSON.stringify(spec.rows.map((r) => [r.key, r.cm, r.how])));
  writeFileSync(`${out}/spec.json`, JSON.stringify(spec.rows, null, 1));
  if (!spec.detected) issues.push("lengths not read from the try-on");

  // A correction, a name, the picture, a note; send.
  const bust = sheet.getByLabel("Bust (cm)");
  if (await bust.count()) await bust.fill(String((spec.rows.find((r) => r.key === "bust")?.cm ?? 90) + 1));
  await sheet.getByPlaceholder("Tailor's name (optional)").fill("Jeanne");
  const look = sheet.getByRole("switch", { name: "My picture wearing it" });
  if (!(await look.isChecked())) await look.check({ force: true });
  await sheet.getByPlaceholder(/Note/).fill("Lined, for the 20th");
  await sheet.getByRole("button", { name: "Send", exact: true }).scrollIntoViewIfNeeded();
  await shot(page, "sheet-ready");
  await sheet.getByRole("button", { name: "Send", exact: true }).click();
  await sheet.getByText("Ready to send").waitFor();
  await shot(page, "sent");
  await page.keyboard.press("Escape");

  const mine = (await json("/sew")).body ?? [];
  const first = mine[0];
  console.log("link", first?.link);
  if (first?.toName !== "Jeanne") issues.push(`toName ${first?.toName}`);

  // ── The tailor opens it, signed out, on a small phone ────────────────────
  const tailorCtx = await browser.newContext({ ...devices["Pixel 5"], viewport: { width: 360, height: 740 } });
  const tp = await tailorCtx.newPage();
  const path = new URL(first.link).pathname;
  await tp.goto(`${BASE}${path}`);
  await tp.getByText("would like this sewn").waitFor({ timeout: 30000 });
  await tp.waitForTimeout(1200);
  await shot(tp, "tailor-top");
  await shot(tp, "tailor-full", true);
  const html = await tp.content();
  if (/chestCm|waistCm|hipsCm|encPath|twin\/|deliverystudio/i.test(html)) issues.push("tailor page shows more than shared");
  if (!(await tp.getByText("Lined, for the 20th").count())) issues.push("note missing");
  const bustSent = spec.rows.find((r) => r.key === "bust")?.cm;
  if (bustSent && !(await tp.getByText(`${bustSent + 1} cm`).count())) issues.push("corrected bust not shown");

  // ── The sender sees it opened ────────────────────────────────────────────
  await page.goto(`${BASE}/sew`);
  await page.getByText("Opened").first().waitFor({ timeout: 15000 });
  await shot(page, "sew-list");

  // ── A Nyambika tailor ────────────────────────────────────────────────────
  await page.goto(`${BASE}/own/${pieceId}`);
  await page.getByRole("button", { name: /Have it sewn/ }).click();
  await sheet.getByText("Lengths read from your try-on").waitFor({ timeout: 30000 });
  const nya = sheet.getByRole("radio", { name: "On Nyambika" });
  if (await nya.count()) {
    await nya.click();
    await shot(page, "sheet-nyambika");
    await sheet.getByRole("button", { name: "Send", exact: true }).click();
    await sheet.getByText("Ready to send").waitFor();
    await shot(page, "sent-nyambika");
    await page.keyboard.press("Escape");
  } else issues.push("no Nyambika tailors offered");

  // ── Take back: the link stops working ────────────────────────────────────
  await json(`/sew/${first.id}`, { method: "DELETE" });
  await tp.reload();
  await tp.getByText(/taken back|ended/).waitFor({ timeout: 15000 });
  await shot(tp, "tailor-gone");
  await tailorCtx.close();
} catch (e) {
  issues.push(`failed: ${e.message.split("\n")[0]}`);
  await shot(page, "failure");
}
writeFileSync(`${out}/console.json`, JSON.stringify(errors, null, 1));
if (errors.length) issues.push(`${errors.length} console errors`);
console.log(`total ${secs()}s`);
await finish();
