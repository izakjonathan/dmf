// Clicks through one booking in a real browser, from request to payment, on made-up data.
// Run `npm run build` first, then `npm run test:browser`. CHROMIUM_PATH can point to an installed browser.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 3190;
const origin = `http://localhost:${port}`;
const act = "The Copper Line";
const musician = { name: "Alma Fictional", email: "alma@example.test" };
const env = { ...process.env, STAGEBOOK_DEMO: "1", VERCEL_ENV: "preview", STAGEBOOK_STORAGE: "", NEXT_TELEMETRY_DISABLED: "1" };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen" }).format(new Date());

assert.ok(await fetch(origin).then(() => false, () => true), `Something else is running on port ${port}. Stop it first.`);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
// Its own process group, because Next.js starts the real server as a child.
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env, stdio: "ignore", detached: true });
const problems = [];
let step = "start";

async function open(context, path) {
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on("dialog", dialog => void dialog.accept());
  page.on("pageerror", error => problems.push(`${step}: ${error.message}`));
  page.on("console", message => { if (message.type() === "error") problems.push(`${step}: ${message.text()}`); });
  await page.goto(path.startsWith("http") ? path : origin + path);
  return page;
}
const fits = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${step}: the page is wider than the phone`);

try {
  for (let tries = 0; ; tries++) {
    if (await fetch(origin + "/control").then(response => response.ok, () => false)) break;
    assert.ok(tries < 60, "The app did not start. Run `npm run build` first.");
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"], baseURL: origin });
  const computer = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"], baseURL: origin });

  step = "new booking on the phone";
  const venue = await open(phone, "/");
  await venue.getByRole("button", { name: "New booking" }).last().click();
  const form = venue.locator("dialog[open]");
  const ok = () => form.locator(".calm-question .calm-primary").click();
  const fill = (name, value) => form.locator(`[name=${name}]:visible`).fill(value);
  await ok();
  await form.getByText("Enter the act’s name to continue.").waitFor();
  await fill("act", act); await ok();
  await fill("date", today); await ok();
  await fill("start", "20:00"); await fill("end", "22:00"); await ok();
  await fill("contactName", "Fictional Contact"); await fill("contactEmail", "contact@example.test"); await ok();
  await form.locator("[name=fee]:visible").waitFor(); await ok();
  await form.locator("[name=venueNotes]:visible").waitFor(); await ok();
  await fill("booker", "Fictional Booker"); await ok();
  await form.getByRole("button", { name: "Save and email the band" }).click();
  // The saved booking opens by itself.
  await venue.locator(`dialog[open][aria-label="${act}"]`).waitFor();
  await fits(venue);

  step = "band links in the control center";
  const desk = await open(computer, "/control?view=bookings");
  await desk.locator(".board-row", { hasText: act }).click();
  await desk.locator(".dash-shortcut", { hasText: "Band links" }).click();
  const links = [];
  for (const index of [0, 1]) {
    await desk.evaluate(() => navigator.clipboard.writeText(""));
    await desk.locator(".dash-panel").getByRole("button", { name: "Copy" }).nth(index).click();
    await desk.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith("http"));
    const link = await desk.evaluate(() => navigator.clipboard.readText());
    links.push(origin + new URL(link).pathname);
  }

  step = "the band adds the show details";
  const band = await open(phone, links[0]);
  await band.getByRole("button", { name: "Add show details" }).first().click();
  const editor = band.locator(".guest-editor");
  await editor.locator("[name=sets]").fill("2");
  await editor.locator("[name=minutesPerSet]").fill("45");
  await editor.locator("[name=expectedMembers]").fill("1");
  await editor.locator("[name=privacyAcknowledged]").check();
  await editor.locator(".calm-primary").click();
  await band.locator(".guest-notice .banner").waitFor();
  await fits(band);

  step = "a musician joins";
  const join = await open(phone, links[1]);
  const details = join.locator("form").first();
  for (const [name, value] of Object.entries({ ...musician, address: "Fictional Street 1, 2200 København N", cpr: "010190-1234", registration: "1234", account: "12345678" }))
    await details.locator(`input[name=${name}]`).fill(value);
  await details.locator("[name=privacyAcknowledged]").check();
  await join.getByRole("button", { name: "Register me" }).click();
  await join.locator(".guest-notice .banner").waitFor();
  assert.equal(await join.getByText("12345678").count(), 0, "Bank details are shown on the shared page");

  step = "the venue signs and sends the contracts";
  await desk.goto(origin + "/control?view=contracts");
  await desk.locator("button, a", { hasText: act }).first().click();
  await desk.locator("#contract-chosen a", { hasText: "Review and sign" }).click();
  await desk.locator("[name=signer]").fill("Fictional Venue");
  await desk.locator("[name=accepted]").check();
  await desk.locator(".sign-form .calm-primary").click();
  await desk.locator(".sign-done").getByRole("button", { name: "Send contracts" }).click();
  await desk.locator(".sign-done", { hasText: "Signed and sent" }).waitFor();

  step = "the musician signs from their link";
  const signing = await desk.evaluate(async name => {
    const view = await (await fetch("/api/bookings")).json();
    const booking = view.bookings.find(item => item.act === name);
    const response = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "signingLink", id: booking.id, data: { memberId: booking.members[0].id } }) });
    return (await response.json()).link;
  }, act);
  const contract = await open(phone, new URL(signing, origin).pathname);
  await contract.locator("[name=email]").fill(musician.email);
  await contract.locator("[name=signatureName]").fill(musician.name);
  await contract.locator("[name=signatureAccepted]").check();
  await contract.getByRole("button", { name: "Sign contract" }).click();
  await contract.getByRole("heading", { level: 1, name: "Signed" }).waitFor();
  const pdf = await phone.request.get(origin + await contract.getByRole("link", { name: "Open as PDF" }).first().getAttribute("href"));
  assert.equal(pdf.headers()["content-type"], "application/pdf");
  await fits(contract);

  step = "the night is confirmed on the phone";
  await venue.goto(origin + "/");
  // The name typed with the booking is filled in here too.
  await venue.waitForFunction(() => document.querySelector('input[placeholder="Your name"]')?.value === "Fictional Booker");
  const night = venue.locator(".night-act", { hasText: act });
  if (await night.locator(".night-head").getAttribute("aria-expanded") === "false") await night.locator(".night-head").click();
  await night.getByRole("button", { name: "Confirm 1 musician played" }).click();
  await venue.getByText("Performance recorded").first().waitFor();

  step = "the payment is recorded";
  await desk.goto(origin + "/control?view=payments");
  await desk.locator(".pay-actions").getByRole("button", { name: "Pick all" }).click();
  await desk.locator(".pay-actions .calm-primary").click();
  await desk.locator("dialog[open] [name=by]").fill("Fictional Booker");
  await desk.locator("dialog[open] .calm-primary, dialog[open] .action-primary").last().click();
  await desk.locator("dialog[open]").waitFor({ state: "detached" });
  await desk.getByRole("button", { name: "Payment history" }).click();
  await desk.getByText(musician.name).first().waitFor();

  step = "every page opens on both sites";
  for (const [context, base] of [[phone, "/"], [computer, "/control"]])
    for (const view of ["", "bookings", "calendar", "contracts", "payments", "reports", "tax-reporting", "musicians", "venue"]) {
      step = `${base}?view=${view}`;
      const page = await open(context, base + (view && "?view=" + view));
      await page.locator("h1").first().waitFor();
      await fits(page);
      await page.close();
    }
  assert.deepEqual(problems, []);
  console.log("The whole booking works in a browser, on the phone and in the control center.");
} catch (error) {
  console.error(`Stopped at: ${step}`);
  // The page used last is not always the newest one, so keep a picture of each.
  const pages = browser.contexts().flatMap(context => context.pages());
  for (const [index, page] of pages.entries())
    await page.screenshot({ path: `browser-test-failure-${index}.png` }).catch(() => undefined);
  console.error(error);
  if (problems.length) console.error(problems);
  process.exitCode = 1;
} finally {
  await browser.close();
  try { process.kill(-server.pid); } catch { /* It has already stopped. */ }
}
