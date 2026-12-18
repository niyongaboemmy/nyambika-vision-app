// Sign-in phone and code fields, typed like people type: spacing, wrong starts, missing digits, paste, other countries,
// editing in the middle, then a real sign-in. Run: CHANNEL=chrome BASE_URL=… node scripts/crawl-phone.mjs [outDir]
import { mkdirSync } from "node:fs";
import { BASE, start } from "./crawl-lib.mjs";

const { page, finish, issues } = await start("phone", { channel: process.env.CHANNEL || undefined });
const out = process.argv[2] ?? new URL("./crawl-output/phone/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const ok = (yes, what) => { console.log(`${yes ? "✅" : "❌"} ${what}`); if (!yes) issues.push(what); };
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/signin`);
const phone = page.getByLabel("Phone number");
const say = () => page.locator('p[id$="-say"]').innerText();
const send = page.getByRole("button", { name: "Send code" });
let asked = 0;
page.on("request", (r) => r.url().includes("/auth/otp/request") && asked++);
const put = async (v) => { await phone.fill(""); await phone.pressSequentially(v, { delay: 15 }); };
try {
  await phone.waitFor();
  await send.click();
  ok((await say()).includes("0788 123 456"), `empty: says what a number looks like (${await say()})`);
  await put("0788abc12");
  ok((await phone.inputValue()) === "0788 12", "letters are ignored and digits space themselves");
  await send.click();
  ok((await say()) === "4 digits missing", `short: ${await say()}`);
  await shot("1-short");
  await put("0711");
  ok((await say()).includes("072, 073, 078 or 079"), "a wrong start is named at once");
  await shot("2-prefix");
  await send.click();
  ok(asked === 0 && !(await page.locator("#code").count()), "no code is asked for while the number is wrong");
  await put("07881234569");
  ok((await phone.inputValue()) === "0788 123 456", "an extra digit does nothing");
  ok(await page.getByText("MTN", { exact: true }).isVisible(), "the network shows for a complete number");
  await shot("3-good");
  await put("0731234567");
  ok(await page.getByText("Airtel", { exact: true }).isVisible(), "073 is Airtel");
  await phone.fill("0788123456");
  for (const w of [320, 360]) { await page.setViewportSize({ width: w, height: 740 }); ok(await phone.evaluate((e) => e.scrollWidth <= e.clientWidth), `the whole number fits at ${w}px`); }
  await page.setViewportSize({ width: 390, height: 844 });
  await phone.evaluate((e) => e.setSelectionRange(6, 6));
  await page.keyboard.press("Backspace");
  await page.keyboard.type("9");
  ok((await phone.inputValue()) === "0788 923 456", `editing in the middle keeps its place (${await phone.inputValue()})`);
  await phone.fill("+250 788 123 456");
  ok((await phone.inputValue()) === "788 123 456", "a pasted +250 number loses its prefix");
  await phone.fill("+254712345678");
  ok((await page.getByLabel("Country").inputValue()) === "KE" && (await phone.inputValue()) === "712 345 678", "a pasted Kenyan number switches the country");
  await shot("4-kenya");
  await page.getByLabel("Country").selectOption("RW");
  const n = `788${String(Date.now()).slice(-6)}`; // without the zero: used to become +788…
  await put(n);
  await page.keyboard.press("Enter");
  await page.locator("#code").waitFor();
  await page.waitForTimeout(500);
  await shot("5-code");
  ok(await page.getByText(`+250 ${n.replace(/(\d{3})(?=\d)/g, "$1 ")}`).isVisible(), "the code step shows the full number");
  ok(await page.getByRole("button", { name: /Send again in/ }).isDisabled(), "sending again waits");
  const dev = await page.locator("button.font-mono").innerText();
  await page.locator("#code").pressSequentially(dev === "111111" ? "222222" : "111111");
  await page.locator('#code[aria-invalid="true"]').waitFor();
  await page.waitForTimeout(600);
  await shot("6-wrong-code");
  const why = await page.locator('[role="alert"]').allInnerTexts();
  ok(why.some((t) => /code/i.test(t)), `a wrong code is marked and explained (${why.join(" / ")})`);
  await page.locator("#code").fill("");
  await page.locator("#code").pressSequentially(dev);
  await page.waitForFunction(() => !document.querySelector("#code"));
  const me = await (await page.request.get(`${BASE}/api/auth/me`)).json();
  ok(me.user.phone === `+250${n}`, "six digits sign in by themselves, as the right number");
  await page.waitForTimeout(1500);
  await shot("7-in");
} catch (e) { issues.push(`stopped: ${e.message.split("\n")[0]}`); await shot("zz"); }
for (let i = issues.length - 1; i >= 0; i--) if (/40[01]/.test(issues[i]) && /verify|status of 400|status of 401/.test(issues[i])) issues.splice(i, 1); // the wrong code on purpose
await finish();
