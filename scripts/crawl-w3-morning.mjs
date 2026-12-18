// Wave 3, part 1, on the test account: Morning mirror (switch on, today's outfit on the twin, Another, home card),
// See it move (garment page) and Gift that fits (make a link; the giver test opens it).
// Run: BASE_URL=http://localhost:3002 API_URL=http://localhost:4000 node scripts/crawl-w3-morning.mjs <outDir>
import { mkdirSync, writeFileSync } from "node:fs";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const out = process.argv[2] ?? "/tmp/w3";
mkdirSync(out, { recursive: true });
const { page, finish, issues } = await start("w3-morning", { channel: "chrome" });
let n = 0;
const shot = async (label, full = false) => {
  n += 1;
  await page.screenshot({ path: `${out}/a${String(n).padStart(2, "0")}-${label}.png`, fullPage: full, caret: "initial" });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 0) issues.push(`${label}: ${over}px horizontal overflow`);
  console.log(`shot ${label}`);
};
const t0 = Date.now();
const secs = () => Math.round((Date.now() - t0) / 1000);
const json = (path, init) => page.evaluate(async ([p, i]) => { const r = await fetch(`/api${p}`, i); return { status: r.status, body: await r.json().catch(() => null) }; }, [path, init ?? {}]);

await signIn(page, "0788254280");
// A clean morning for the test: any of today's from an earlier run would hide the first-run path.
try {
  // ── Morning mirror ─────────────────────────────────────────────────────
  await page.goto(`${BASE}/morning`);
  await page.getByRole("heading", { name: "Every day" }).waitFor();
  await page.waitForTimeout(1500);
  await shot("morning-first", true);
  const sw = page.getByRole("switch", { name: "Morning mirror" });
  if (!(await sw.isChecked())) await sw.click({ force: true });
  await page.getByLabel("Ready at").waitFor();
  await page.getByLabel("Ready at").selectOption("6");
  await page.getByLabel("Town").selectOption("Musanze");
  const saved = await json("/habits");
  console.log("habit", JSON.stringify(saved.body?.habit ?? saved.body));
  if (saved.body?.morningHour !== 6 && saved.body?.habit?.morningHour !== 6) issues.push("morning hour did not save");
  // Switching on makes today's at once; if not, the button does.
  await page.waitForTimeout(1500);
  const dress = page.getByRole("button", { name: "Dress me for today" });
  if (await dress.isVisible()) await dress.click();
  else if (await page.getByText("That didn't come out clearly").isVisible()) await page.getByRole("button", { name: "Another" }).click();
  await page.locator('[data-testid="making"], .tw-sheen').first().waitFor({ timeout: 20000 }).catch(() => issues.push("no making state"));
  await page.waitForTimeout(1200);
  await shot("morning-making");
  await page.locator('img[alt$="AI preview"]').first().waitFor({ timeout: 900000 });
  console.log(`morning look ready in ${secs()}s`);
  await page.waitForTimeout(2500);
  await shot("morning-ready");
  const m1 = await json("/habits/morning");
  writeFileSync(`${out}/morning.json`, JSON.stringify(m1.body, null, 2));
  console.log("weather", m1.body?.weather, "| reason", m1.body?.looks?.[0]?.reason, "| items", m1.body?.looks?.[0]?.items?.map((i) => i.title).join("+"));

  // See it move on the morning look.
  await page.getByRole("button", { name: "Move" }).click();
  await page.waitForTimeout(800);
  await shot("morning-move-1");
  await page.waitForTimeout(1600);
  await shot("morning-move-2");
  await page.getByRole("button", { name: "Move" }).click();

  // Another.
  const t1 = Date.now();
  await page.getByRole("button", { name: "Another" }).click();
  await page.waitForTimeout(1500);
  await shot("morning-another-making");
  await page.waitForFunction(() => document.querySelectorAll('[role="tab"]').length >= 2, null, { timeout: 30000 }).catch(() => issues.push("no second dot after Another"));
  await page.waitForFunction(() => { const s = document.querySelector('[role="tab"][aria-selected="true"]'); return s && s === [...document.querySelectorAll('[role="tab"]')].at(-1) && document.querySelector('img[alt$="AI preview"]'); }, null, { timeout: 900000 }).catch(() => issues.push("second morning look never showed"));
  console.log(`another ready in ${Math.round((Date.now() - t1) / 1000)}s`);
  await page.waitForTimeout(2500);
  await shot("morning-another");
  await page.setViewportSize({ width: 360, height: 740 });
  await page.waitForTimeout(600);
  await shot("morning-360", true);
  await page.setViewportSize({ width: 412, height: 839 });

  // Home: the morning card leads.
  await page.goto(`${BASE}/`);
  await page.getByRole("link", { name: /Morning mirror/ }).waitFor({ timeout: 15000 }).catch(() => issues.push("no morning card on home"));
  await page.waitForTimeout(1200);
  await shot("home-card");

  // ── See it move on a garment page ─────────────────────────────────────
  const tried = await json("/looks/tried");
  const row = (tried.body?.items ?? tried.body ?? []).find((r) => r.image);
  if (row) {
    const url = `${BASE}/m/${row.maker.handle}/pieces/${row.product.id}`;
    await page.goto(url);
    const move = page.getByRole("button", { name: "Move" });
    await move.waitFor({ timeout: 20000 }).catch(() => issues.push(`no Move on garment page ${url}`));
    if (await move.isVisible()) {
      await move.click();
      await page.waitForTimeout(700);
      await shot("garment-move-1");
      await page.waitForTimeout(1600);
      await shot("garment-move-2");
      // Fit X-ray takes the stage over.
      const xray = page.getByRole("button", { name: /Fit X-ray/ });
      if (await xray.isVisible()) {
        await xray.click();
        await page.waitForTimeout(600);
        if ((await move.getAttribute("aria-pressed")) === "true") issues.push("Move stayed on under Fit X-ray");
        await shot("garment-xray-stops-move");
      }
    }
  } else issues.push("no tried look for See it move");

  // ── Gift that fits: the owner's link ──────────────────────────────────
  await page.goto(`${BASE}/trust`);
  await page.getByRole("link", { name: /Gift that fits/ }).click();
  await page.waitForURL(/\/gifts/);
  for (const g of (await json("/gift/access")).body ?? []) await json(`/gift/access/${g.id}`, { method: "DELETE" });
  await page.reload();
  await page.getByPlaceholder(/For who/).fill("Aline");
  await page.getByRole("button", { name: "Make link" }).click();
  await page.getByText("Not opened yet").waitFor();
  await shot("gifts-owner");
  const grants = (await json("/gift/access")).body;
  writeFileSync(`${out}/gift.json`, JSON.stringify(grants));
  console.log("gift link", grants?.[0]?.link);
} catch (e) {
  issues.push(`failed: ${e.message.split("\n")[0]}`);
  await shot("failure");
}
console.log(`total ${secs()}s`);
await finish();
