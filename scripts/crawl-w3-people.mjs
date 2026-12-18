// Wave 3, part 2, with more than one person.
// Gift that fits: a fresh giver opens the owner's link (from part 1's gift.json), sees a piece on the owner's twin, gets
//   the size only, and adds it to their bag as a gift. Checks nothing private comes back.
// Dress the family: the host starts a group from their fabric, a second member (synthetic persona 2, a fictional AI
//   adult) joins with consent switches, picks a style, and the host sends one order.
// Run: BASE_URL=http://localhost:3002 API_URL=http://localhost:4000 node scripts/crawl-w3-people.mjs <outDir>
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const { devices } = createRequire(new URL("../apps/web/package.json", import.meta.url))("@playwright/test");

const out = process.argv[2] ?? "/tmp/w3";
const part = process.env.PART ?? "gift,family";
const { browser, page: host, finish, issues } = await start("w3-people", { channel: "chrome" });
let n = 0;
const shot = async (page, label, full = false) => {
  n += 1;
  await page.screenshot({ path: `${out}/b${String(n).padStart(2, "0")}-${label}.png`, fullPage: full, caret: "initial" });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 0) issues.push(`${label}: ${over}px horizontal overflow`);
  console.log(`shot ${label}`);
};
const json = (page, path, init) => page.evaluate(async ([p, i]) => { const r = await fetch(`/api${p}`, { ...i, headers: { "content-type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => null) }; }, [path, init ?? {}]);
const person = async (phone) => {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "en-US" });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => issues.push(`${phone} pageerror: ${e.message}`));
  p.on("response", (r) => r.status() >= 500 && issues.push(`${phone} HTTP ${r.status()} ${r.url()}`));
  await signIn(p, phone);
  return p;
};
const secs = (t) => Math.round((Date.now() - t) / 1000);

try {
  await signIn(host, "0788254280");

  // ── Gift that fits ────────────────────────────────────────────────────
  if (part.includes("gift")) {
    // The owner makes the link; with no name on the account yet, they give a first name (all the giver sees).
    await host.goto(`${BASE}/gifts`);
    for (const g of (await json(host, "/gift/access")).body ?? []) await json(host, `/gift/access/${g.id}`, { method: "DELETE" });
    await host.reload();
    const yourName = host.getByPlaceholder(/Your first name/);
    await host.getByPlaceholder(/For who/).waitFor();
    if (await yourName.waitFor({ timeout: 4000 }).then(() => true, () => false)) { await yourName.fill("Aline"); console.log("owner asked for a first name"); }
    await host.getByPlaceholder(/For who/).fill("Eric");
    await shot(host, "gift-owner-make");
    await host.getByRole("button", { name: "Make link" }).click();
    await host.getByText("Not opened yet").waitFor();
    const link = (await json(host, "/gift/access")).body[0].link.replace(/^https?:\/\/[^/]+/, BASE);
    const giver = await person("0788300001");
    await giver.goto(link);
    await giver.getByRole("heading", { name: /Pieces for/ }).waitFor({ timeout: 20000 });
    const token = link.split("/g/")[1];
    const open = await json(giver, `/gift/to/${token}`);
    const leaked = JSON.stringify(open.body).match(/\/private\/|measure|chestCm|waistCm|hipCm|encPath|twin\//i);
    if (leaked) issues.push(`gift view leaks: ${leaked[0]}`);
    console.log(`gift: ${open.body.pieces.length} pieces for ${open.body.name}`);
    await shot(giver, "gift-giver-open");
    // A piece not already made for them, preferring a dress.
    const seen = new Set(open.body.seen.map((s) => s.variantId));
    const pick = open.body.pieces.find((p) => !seen.has(p.variantId) && /dress/i.test(p.category)) ?? open.body.pieces.find((p) => !seen.has(p.variantId)) ?? open.body.pieces[0];
    await giver.getByRole("button", { name: pick.title }).first().click();
    const see = giver.getByRole("button", { name: /See it on/ });
    await see.waitFor({ timeout: 15000 }).catch(() => undefined);
    const t = Date.now();
    if (await see.isVisible()) { await see.click(); await giver.waitForTimeout(1500); await shot(giver, "gift-making"); }
    await giver.locator('img[alt$="AI preview"]').waitFor({ timeout: 900000 });
    console.log(`gift look in ${secs(t)}s`);
    await giver.waitForTimeout(2000);
    await shot(giver, "gift-look");
    const size = await giver.getByText(/fits|not known/).first().textContent();
    console.log("size line:", size);
    const look = await json(giver, `/gift/to/${token}/look/${pick.variantId}`);
    if (Object.keys(look.body).some((k) => !["look", "size", "sizes", "piece"].includes(k))) issues.push(`gift look has extra keys ${Object.keys(look.body)}`);
    const add = giver.getByRole("button", { name: "Add to bag as a gift" });
    if (await add.isEnabled()) {
      await add.click();
      await giver.getByRole("link", { name: "In your bag" }).waitFor();
      await shot(giver, "gift-added");
      await giver.goto(`${BASE}/bag`);
      await giver.getByText("Gift for Aline").waitFor({ timeout: 10000 }).catch(() => issues.push("bag line not marked as a gift"));
      await giver.waitForTimeout(1000);
      await shot(giver, "gift-bag");
    } else issues.push("no size known, so no gift could be added");
    // A third person cannot use the same link.
    const other = await person("0788300003");
    const taken = await json(other, `/gift/to/${token}`);
    console.log("third person:", taken.status, taken.body?.code);
    if (taken.status < 400) issues.push("a third person opened a link already bound to a giver");
    await other.context().close();
    // The owner sees it was opened and a gift waits; then takes it back.
    await host.goto(`${BASE}/gifts`);
    await host.getByText(/gift in bag|Opened/).waitFor({ timeout: 10000 }).catch(() => issues.push("owner does not see the link was used"));
    await shot(host, "gift-owner-after");
    await host.getByRole("button", { name: "Take back" }).first().click();
    await host.waitForTimeout(1000);
    const gone = await json(giver, `/gift/to/${token}`);
    console.log("after take back:", gone.status, gone.body?.code);
    if (gone.status < 400) issues.push("giver could still open the link after it was taken back");
    await giver.context().close();
  }

  // ── Dress the family ──────────────────────────────────────────────────
  if (part.includes("family")) {
    await host.goto(`${BASE}/own/nW26Eg00Qg9S`);
    await host.getByRole("button", { name: "Dress the family in this fabric" }).click();
    await host.getByPlaceholder(/Name the day/).fill("Umuganura");
    await host.getByLabel("Date").fill("2027-08-06");
    await shot(host, "family-start");
    await host.getByRole("button", { name: "Create and invite" }).click();
    await host.waitForURL(/\/family\//, { timeout: 60000 });
    const groupId = host.url().split("/family/")[1];
    await host.waitForTimeout(2500);
    await shot(host, "family-host-new", true);
    const view = (await json(host, `/family/${groupId}`)).body;
    const invite = view.link.replace(/^https?:\/\/[^/]+/, BASE);
    writeFileSync(`${out}/family.json`, JSON.stringify({ groupId, invite }));

    // Member: a synthetic persona twin (fictional AI adult), then the invitation.
    const member = await person("0788300002");
    await json(member, "/auth/me", { method: "PATCH", body: JSON.stringify({ wears: "WOMEN", name: "Grace Uwase" }) });
    const tw = await json(member, "/twin");
    if (!tw.body?.twin) console.log("persona twin:", (await json(member, "/twin/persona", { method: "POST", body: JSON.stringify({ persona: 2, consent: true, locale: "en" }) })).status);
    await member.goto(invite);
    await member.getByRole("heading", { name: "Umuganura" }).waitFor({ timeout: 20000 });
    await member.getByRole("switch", { name: "Share my size for the order" }).check({ force: true });
    await shot(member, "family-invite");
    const t = Date.now();
    await member.getByRole("button", { name: "Join and see it on me" }).click();
    await member.waitForURL(/\/family\//, { timeout: 180000 });
    console.log(`joined in ${secs(t)}s`);
    // Joining starts her first style straight away.
    const t3 = Date.now();
    await member.locator('img[alt$="AI preview"]').nth(1).waitFor({ timeout: 900000 }).then(() => console.log(`her look on the group page in ${secs(t3)}s`), () => issues.push("her look never came after joining"));
    await member.waitForTimeout(1500);
    await shot(member, "family-member-joined", true);
    // Pick a style: the page makes it on her twin.
    await member.getByRole("link", { name: "Pick your style" }).click();
    await member.waitForURL(/\/own\//);
    const t2 = Date.now();
    await member.locator('img[alt$="AI preview"]').first().waitFor({ timeout: 900000 }).catch(() => issues.push("member style never rendered"));
    console.log(`member style in ${secs(t2)}s`);
    await member.waitForTimeout(1500);
    await shot(member, "family-member-style");
    await member.goBack();
    await member.waitForTimeout(3000);
    await shot(member, "family-member-group", true);

    // Host: everyone, then one order.
    await host.reload();
    await host.getByText("Grace").waitFor({ timeout: 15000 }).catch(() => issues.push("host does not see the member"));
    await host.waitForTimeout(2500);
    await shot(host, "family-host-all", true);
    const after = (await json(host, `/family/${groupId}`)).body;
    const grace = after.members.find((m) => m.name === "Grace");
    console.log("member as host sees her:", JSON.stringify({ style: grace?.style, size: grace?.size, image: Boolean(grace?.image) }));
    const send = host.getByRole("button", { name: /Send$/ }).first();
    if (await send.isVisible()) {
      await send.click();
      await host.getByText(/sent to the tailor/).waitFor({ timeout: 30000 }).catch(() => issues.push("family order not sent"));
      await shot(host, "family-ordered");
    } else issues.push("no tailor to send the family order to");
    await host.setViewportSize({ width: 360, height: 740 });
    await host.waitForTimeout(600);
    await shot(host, "family-360", true);
    await member.context().close();
  }
} catch (e) {
  issues.push(`failed: ${e.message.split("\n")[0]}`);
  await shot(host, "failure").catch(() => undefined);
}
await finish();
