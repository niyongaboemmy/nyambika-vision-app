// Wave 4 on the test account: Look diary ("I wore this" on the morning look, a closet piece and a try-on; past days;
// the timeline; edit and remove; the "last time" hint on an upcoming family event) and Light test (three scenes on
// the morning look and on a garment page; Move steps aside and comes back).
// Run: BASE_URL=http://localhost:3002 API_URL=http://localhost:4000 node scripts/crawl-w4.mjs <outDir>
import { mkdirSync, writeFileSync } from "node:fs";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const out = process.argv[2] ?? "/tmp/w4";
const EVENT = process.env.EVENT_ID ?? "w4famlunch0000000000000001";
mkdirSync(out, { recursive: true });
const { page, finish, issues } = await start("w4", { channel: "chrome" });
let n = 0;
const shot = async (label, full = false) => {
  n += 1;
  await page.screenshot({ path: `${out}/b${String(n).padStart(2, "0")}-${label}.png`, fullPage: full, caret: "initial" });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 0) issues.push(`${label}: ${over}px horizontal overflow`);
  console.log(`shot ${label}`);
};
const json = (path, init) => page.evaluate(async ([p, i]) => { const r = await fetch(`/api${p}`, { ...i, headers: { "content-type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => null) }; }, [path, init ?? {}]);
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));

await signIn(page, "0788254280");
try {
  // A clean diary.
  for (const e of (await json("/diary")).body?.entries ?? []) await json(`/diary/${e.id}`, { method: "DELETE" });

  // ── Empty diary ──────────────────────────────────────────────────────────
  await page.goto(`${BASE}/diary`);
  await page.getByText("Your diary is empty").waitFor();
  await shot("diary-empty");

  // ── I wore this: morning look ────────────────────────────────────────────
  await page.goto(`${BASE}/morning`);
  const wore = page.getByRole("button", { name: "I wore this" });
  await wore.waitFor({ timeout: 30000 });
  await wore.click();
  await page.getByRole("button", { name: "Worn today" }).waitFor();
  await shot("morning-worn");
  // Survives a reload.
  await page.reload();
  await page.getByRole("button", { name: "Worn today" }).waitFor({ timeout: 15000 });

  // ── Closet piece ─────────────────────────────────────────────────────────
  await page.goto(`${BASE}/closet`);
  const marks = page.getByRole("button", { name: "I wore this" });
  await marks.first().waitFor();
  const before = await marks.count();
  await marks.nth(1).click();
  await page.getByRole("button", { name: "Worn today" }).first().waitFor();
  if ((await marks.count()) !== before - 1) issues.push("closet: mark did not turn on");
  await shot("closet-worn");

  // ── A try-on ─────────────────────────────────────────────────────────────
  await page.goto(`${BASE}/looks`);
  await page.locator("main ul li button").first().waitFor();
  await page.locator("main ul li button").first().click();
  const sheetWore = page.getByRole("dialog").getByRole("button", { name: "I wore this" });
  await sheetWore.waitFor();
  await sheetWore.click();
  await page.getByRole("dialog").getByRole("button", { name: "Worn today" }).waitFor();
  await shot("look-worn");
  // Undo, and again: one tap each way.
  await page.getByRole("dialog").getByRole("button", { name: "Worn today" }).click();
  await sheetWore.waitFor();
  await sheetWore.click();
  await page.getByRole("dialog").getByRole("button", { name: "Worn today" }).waitFor();

  // ── Past days (as if marked then) ────────────────────────────────────────
  const closet = (await json("/own/closet")).body ?? [];
  const pink = closet.find((p) => p.colourHex?.toLowerCase() === "#cb0054") ?? closet[0];
  const teal = closet.find((p) => p.colourHex?.toLowerCase() === "#1a8b8b") ?? closet[1];
  const a = await json("/diary", { method: "POST", body: JSON.stringify({ source: "OWN", sourceId: pink.id, day: "2026-08-06", occasion: "family", withWhom: "Mama and my sisters" }) });
  const b = await json("/diary", { method: "POST", body: JSON.stringify({ source: "OWN", sourceId: teal.id, day: "2026-11-01", occasion: "church" }) });
  if (a.status !== 201 || b.status !== 201) issues.push(`past entries: ${a.status} ${b.status}`);
  const bad = await page.request.post(`${BASE}/api/diary`, { data: { source: "OWN", sourceId: "nope" } }).then((r) => ({ status: r.status() }));
  if (bad.status !== 404) issues.push(`unknown piece: ${bad.status}`);

  // ── Timeline and hint ────────────────────────────────────────────────────
  await page.goto(`${BASE}/diary`);
  await page.getByRole("heading", { name: "August 2026" }).waitFor();
  const hint = (await json("/diary")).body?.upcoming?.find((u) => u.eventId === EVENT)?.hint;
  console.log("hint", hint?.text);
  if (!hint?.text?.startsWith("Last family event (August) you wore the pink dress.")) issues.push(`hint: ${hint?.text}`);
  await shot("diary-timeline", true);
  const filter = page.getByRole("group", { name: "What kind of day" });
  await filter.getByRole("button", { name: "Church" }).click();
  await shot("diary-filter-church");
  await filter.getByRole("button", { name: "All" }).click();

  // Edit: with whom, and the kind of day.
  await page.getByRole("button", { name: /^Fri\s*18/ }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByPlaceholder("With whom").fill("Grace");
  await sheet.getByRole("radio", { name: "Work" }).click();
  await sheet.getByPlaceholder("With whom").blur();
  await page.waitForTimeout(800);
  await shot("diary-edit");
  const edited = (await json("/diary")).body.entries.find((e) => e.withWhom === "Grace");
  if (edited?.occasion !== "office") issues.push(`edit: ${JSON.stringify(edited)}`);
  // Remove (two taps).
  await sheet.getByRole("button", { name: "Remove from diary" }).click();
  await sheet.getByRole("button", { name: "Remove from diary?" }).click();
  await sheet.waitFor({ state: "detached" });
  const left = (await json("/diary")).body.entries.length;
  console.log("entries left", left);
  if (left !== 4) issues.push(`entries after remove: ${left}`);

  // ── Event page hint ──────────────────────────────────────────────────────
  await page.goto(`${BASE}/wardrobe/events/${EVENT}`);
  await page.getByText(/Last family event/).waitFor();
  await shot("event-hint");

  // ── Light test: morning ──────────────────────────────────────────────────
  await page.goto(`${BASE}/morning`);
  const lightBtn = page.getByRole("button", { name: "Light", exact: true });
  await lightBtn.waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: "Move" }).waitFor();
  await shot("light-closed");
  await lightBtn.click();
  for (const s of ["Garden", "Day", "Hall"]) {
    await page.getByRole("radio", { name: s }).click();
    await page.waitForTimeout(700);
    await shot(`light-${s.toLowerCase()}`);
  }
  if (await page.getByRole("button", { name: "Move" }).isVisible()) issues.push("Move still shown under Light");
  await lightBtn.click();
  await page.getByRole("button", { name: "Move" }).waitFor({ timeout: 3000 });
  // Move playing: Light steps aside; stopping brings it back.
  await page.getByRole("button", { name: "Move" }).click();
  await page.waitForTimeout(400);
  if (await lightBtn.isVisible()) issues.push("Light shown while moving");
  await page.getByRole("button", { name: "Move" }).click();
  await lightBtn.waitFor({ timeout: 3000 });

  // ── Light test: a garment page with a try-on ─────────────────────────────
  const lib = (await json("/looks/library")).body ?? [];
  const l = lib.find((x) => x.status === "DELIVERED");
  if (l) {
    await page.goto(`${BASE}/m/${l.maker.handle}/pieces/${l.product.id}?on=me&colour=${l.variant.id}`);
    const lb = page.getByRole("button", { name: "Light", exact: true });
    await lb.waitFor({ timeout: 30000 });
    await lb.click();
    await page.getByRole("radio", { name: "Hall" }).click();
    await page.waitForTimeout(700);
    await shot("garment-light-hall");
    await lb.click();
  }

  // ── 360 px ───────────────────────────────────────────────────────────────
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [path, label] of [["/diary", "diary"], ["/closet", "closet"], [`/wardrobe/events/${EVENT}`, "event"]]) {
    await page.goto(`${BASE}${path}`);
    await page.waitForTimeout(2000);
    await shot(`360-${label}`);
  }
  await page.goto(`${BASE}/morning`);
  await page.getByRole("button", { name: "Light", exact: true }).click({ timeout: 30000 });
  await page.getByRole("radio", { name: "Hall" }).click();
  await page.waitForTimeout(700);
  await shot("360-light-hall");
  const pick = await page.getByRole("radiogroup", { name: "Light preview" }).boundingBox();
  const stage = await page.locator("canvas[role=img]").boundingBox();
  if (pick && stage && (pick.x < stage.x || pick.x + pick.width > stage.x + stage.width)) issues.push(`360: light picker wider than the picture (${Math.round(pick.width)} vs ${Math.round(stage.width)})`);
} catch (e) {
  issues.push(`failed: ${e.message.split("\n")[0]}`);
  await shot("failure");
}
writeFileSync(`${out}/console.json`, JSON.stringify(errors, null, 1));
if (errors.length) issues.push(`${errors.length} console errors`);
await finish();
