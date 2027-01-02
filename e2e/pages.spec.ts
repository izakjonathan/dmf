import { expect, test } from "@playwright/test";
import { booking, computerSize, emailedLink, expectFits, fillMusician, fillNewBooking, newShow, phoneSize, today, visitor, watch } from "./stagebook";

const views = ["", "?view=bookings", "?view=calendar", "?view=payments", "?view=contracts", "?view=musicians", "?view=reports", "?view=tax-reporting", "?view=venue", "?view=dashboard"];
const pages = [...views.map((view) => "/" + view), "/directory", "/register/demo", "/register/demo-contract"];

for (const path of pages) {
  for (const scheme of ["light", "dark"] as const) {
    test(`${path} opens in ${scheme}`, async ({ page }) => {
      const problems = watch(page);
      await page.emulateMedia({ colorScheme: scheme });
      await page.addInitScript((value) => localStorage.setItem("stagebook-scheme", value), scheme);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).or(page.locator("main h2")).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectFits(page);
      expect(problems).toEqual([]);
    });
  }
}

test("a phone opens on the night, a computer on the office’s Today, and turning a phone keeps it on the night", async ({ page }) => {
  const first = page.getByRole("heading", { level: 1 });
  await page.setViewportSize(phoneSize);
  await page.goto("/");
  // The title is tonight's job, so the page is known by its strip of nights and, on a computer, by the payments beside it.
  await expect(first).toHaveText(/tonight/i);
  await expect(page.locator(".night-act").first()).toBeVisible();
  await page.setViewportSize({ width: phoneSize.height, height: phoneSize.width });
  await expect(page.locator(".night-act").first()).toBeVisible();
  await expectFits(page);
  await page.setViewportSize(computerSize);
  await expect(page.locator(".night-line")).toBeVisible();
  await expect(first).toHaveText(/tonight/i);
});

test("the top bar fits with a number on every page that can have one", async ({ page }) => {
  // Copies of a booking that waits for the venue, some of them ready to pay, so the numbers get two digits.
  await page.route("**/api/workspace**", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const sample = data.bookings?.find((entry: { act: string }) => entry.act === "Sofie Lund Trio");
    if (sample) for (let index = 0; index < 24; index += 1) data.bookings.push({ ...sample, id: crypto.randomUUID(), act: `Copy ${index}`,
      ...(index % 2 && { workflow: { label: "Ready to pay", action: "pay" },
        members: sample.members.map((member: object) => ({ ...member, status: "Ready to pay" })) }) });
    await route.fulfill({ response, json: data });
  });
  await page.setViewportSize(computerSize);
  await page.goto("/");
  const bar = page.getByRole("banner");
  await expect(bar.getByRole("button", { name: /^Payments \d\d/ })).toBeVisible();
  // A phone on its side, and both sides of each width where the bar changes.
  for (const width of [821, 844, 932, 961, 1024, 1101, 1260, 1261, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectFits(page);
    const [outer, last] = [(await bar.boundingBox())!, (await bar.getByRole("button", { name: "New booking" }).boundingBox())!];
    expect(last.x + last.width, `New booking stays inside the bar at ${width}`).toBeLessThanOrEqual(outer.x + outer.width);
  }
});

test("a broken link says what to do", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We can’t find this page");
  await expect(page.getByRole("link", { name: "Go to Stagebook" })).toBeVisible();
  await expectFits(page);
  for (const path of ["/b/", "/register/"]) {
    await page.goto(path + "0".repeat(64));
    await expect(page.getByRole("alert").filter({ hasText: /ask (them|the venue) for a new/i })).toBeVisible();
    await expectFits(page);
  }
});

test("a musician's details are asked in steps, and going back keeps what was typed", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/register/demo");
  const next = page.getByRole("button", { name: "Continue" }), title = (name: string) => page.getByRole("heading", { name, exact: true });
  await next.click();
  await expect(title("About you"), "a missing answer keeps the step open").toBeVisible();
  const legalName = page.getByLabel("Legal name");
  await expect(page.getByRole("alert").filter({ hasText: "Enter your legal name." })).toBeVisible();
  await expect(legalName).toBeFocused();
  await expect(legalName).toHaveAttribute("aria-invalid", "true");
  await legalName.fill("A");
  await expect(legalName).not.toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Legal name").fill("Anna Example");
  await page.getByLabel("Email").fill("anna@example.test");
  await page.getByLabel("Full address").fill("Sample Street 1, 2200 Copenhagen");
  await next.click();
  await expect(title("How you are paid")).toBeFocused();
  await page.getByLabel("CPR number").fill("010190-1234"); // made up
  await page.getByLabel("Bank registration number").fill("0000");
  await page.getByLabel("Bank account number").fill("0000000000");
  await page.goBack();
  await expect(page.getByLabel("Legal name"), "the browser's back button goes one step back").toHaveValue("Anna Example");
  await next.click();
  await expect(page.getByLabel("CPR number")).toHaveValue("010190-1234");
  await next.click();
  await page.getByLabel("Start time").fill("20:00");
  await page.getByLabel("End time").fill("21:00");
  await page.getByLabel("Number of sets").fill("1");
  await page.getByLabel("Minutes per set").fill("45");
  await next.click();
  await expect(title("Check and send")).toBeVisible();
  await expect(page.getByText("0000 0000000000")).toBeVisible();
  await expect(page.getByText("010190-1234"), "the CPR number is not repeated in full").toHaveCount(0);
  await expectFits(page);
  await page.getByRole("button", { name: "Change You" }).click();
  await page.getByLabel("Legal name").fill("Anna Sample");
  for (let step = 0; step < 3; step += 1) await next.click();
  await expect(page.getByText("Anna Sample")).toBeVisible();
  await page.getByLabel(/I acknowledge/).check();
  await page.getByRole("button", { name: "Send my details" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("New booking lies over the page it was opened from, and closing it leaves that page as it was", async ({ page }) => {
  await page.goto("/?view=payments");
  await expect(page).toHaveTitle("Payments · Stagebook");
  const history = page.getByRole("button", { name: "Payment history" }).first();
  await history.click();
  const button = page.getByRole("button", { name: "New booking" }).first();
  await button.click();
  const dialog = page.getByRole("dialog", { name: "New booking" });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveTitle("Payments · Stagebook");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/view=payments/);
  await expect(page).toHaveTitle("Payments · Stagebook");
  await expect(history).toHaveAttribute("aria-pressed", "true");
  await expect(button).toBeFocused();
  // The browser's Back closes it too, and does not leave the page.
  await button.click();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveTitle("Payments · Stagebook");
  await expect(history).toHaveAttribute("aria-pressed", "true");
});

test("the tabs of Payments stand still, and each has its own address for Back and reload", async ({ page }) => {
  await page.goto("/?view=payments");
  const tabs = page.getByRole("group", { name: "Views" }), tab = (name: RegExp) => tabs.getByRole("button", { name });
  await expect(page.locator(".pay-total")).toBeVisible();
  const title = page.getByRole("heading", { level: 1 });
  const first = await title.textContent();
  // The row of tabs is the same one all the way, and it never leaves its place.
  await tabs.evaluate((row) => {
    const at = row.getBoundingClientRect();
    const seen = window as unknown as { moved: boolean };
    seen.moved = false;
    const look = () => {
      const now = row.getBoundingClientRect();
      if (!row.isConnected || Math.abs(now.x - at.x) > 0.5 || Math.abs(now.y - at.y) > 0.5) seen.moved = true;
      requestAnimationFrame(look);
    };
    look();
  });
  for (const name of [/^Payment history/, /^Reports/, /^Tax reporting/, /^Payment history/]) {
    await tab(name).click();
    await expect(tab(name)).toHaveAttribute("aria-pressed", "true");
    await expect(tab(name)).toBeFocused();
    await page.waitForTimeout(350);
  }
  expect(await page.evaluate(() => (window as unknown as { moved: boolean }).moved)).toBe(false);
  await expect(page).toHaveURL(/view=payments&tab=history/);
  await page.reload();
  await expect(title).toHaveText("Payment history");
  await page.goBack();
  await expect(title).toHaveText("Tax reporting");
  await page.goBack(); await page.goBack();
  await expect(title).toHaveText("Payment history");
  await page.goBack();
  await expect(title).toHaveText(first!);
});

test("a window with an older version loads the new one at the next page change, and only once", async ({ page }) => {
  let version = "";
  await page.route("**/api/workspace?desk=1", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...(version && { "x-stagebook-version": version }) } });
  });
  let loads = 0;
  page.on("load", () => { loads++; });
  const open = (name: RegExp) => page.getByRole("button", { name }).filter({ visible: true }).first().click();
  await page.goto("/?view=bookings");
  await expect(page.getByRole("button", { name: /^Payments/ }).filter({ visible: true }).first()).toBeVisible();
  // The same version: pages change without loading again.
  await open(/^Payments/);
  await expect(page).toHaveURL(/view=payments/);
  expect(loads).toBe(1);
  // A newer one is found, here as the workspace is read. Nothing happens until the page is changed.
  version = "newer";
  await page.reload();
  await expect(page.locator(".pay-total")).toBeVisible();
  expect(loads).toBe(2);
  await page.getByRole("group", { name: "Views" }).getByRole("button", { name: "Payment history" }).click();
  await expect.poll(() => loads).toBe(3);
  await expect(page).toHaveURL(/view=payments&tab=history/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Payment history");
  // This page is still the old one, and it does not go round in circles.
  await page.getByRole("group", { name: "Views" }).getByRole("button", { name: /^Reports/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reports");
  expect(loads).toBe(3);
});

test("links to the old control center still open the right page", async ({ page }) => {
  for (const [old, now] of [["/control", "/"], ["/control?view=payments", "/?view=payments"], ["/control?booking=x#booking-details", "/?booking=x#booking-details"], ["/control?directory=1", "/directory"]]) {
    await page.goto(old);
    const url = new URL(page.url());
    expect(url.pathname + url.search + url.hash).toBe(now);
  }
});

test("Tick all waits for the bank details, leaves out who has none, and keeps what was ticked by hand", async ({ page }) => {
  // Two acts that only this page knows: Ada has no bank details, Bo and Cleo do.
  await page.route("**/api/workspace**", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const sample = data.bookings?.find((entry: { act: string }) => entry.act === "Sofie Lund Trio");
    if (sample) data.bookings = [["Ada"], ["Bo", "Cleo"]].map((names, index) => ({ ...sample, id: `act-${index}`, act: `Act ${index}`, workflow: { label: "Ready to pay", action: "pay" },
      members: names.map((name) => ({ ...sample.members[0], id: name, name, amount: 315000, paymentType: "Bank transfer", status: "Ready to pay" })) }));
    await route.fulfill({ response, json: data });
  });
  let mode: "wait" | "fail" | "answer" = "wait", release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/bookings?accounts=*", async (route) => {
    if (mode === "wait") await held;
    if (mode === "fail") return route.fulfill({ status: 500, json: { error: "No answer" } });
    await route.fulfill({ json: { accounts: ["Ada", "Bo", "Cleo"].map((name) => ({ memberId: name, name, email: "", ...(name !== "Ada" && { registration: "••••", account: "••••6789" }) })) } });
  });
  await page.goto("/?view=payments");
  const total = page.locator(".pay-total"), status = total.getByRole("status");
  const all = total.getByRole("button", { name: /^Tick all/ });
  await expect(all).toBeDisabled();
  await expect(status).toHaveText("0 of 3 ticked");

  // A failed lookup says so and can be tried again.
  mode = "fail"; release();
  await expect(total.getByRole("alert")).toHaveText("Could not check the bank details");
  await expect(all).toHaveCount(0);
  mode = "answer";
  await total.getByRole("button", { name: "Try again" }).click();
  await expect(all).toBeEnabled();
  await expect(all).toHaveText("Tick all with bank details");
  await expect(total).toContainText("3.150 kr. is waiting for bank details");

  // The one without bank details can still be ticked by hand, and Tick all adds the rest without losing it.
  await page.getByRole("button", { name: /^Act 0/ }).click();
  const lacking = page.getByRole("checkbox", { name: "Ada, paid" });
  await all.click();
  await expect(status).toHaveText("2 of 3 ticked");
  await expect(lacking).not.toBeChecked();
  await total.getByRole("button", { name: "Clear" }).click();
  await lacking.check();
  await expect(status).toHaveText("1 of 3 ticked");
  await expect(total.getByRole("button", { name: "Clear" }), "the others are still unticked").toHaveCount(0);
  await all.click();
  await expect(status).toHaveText("3 of 3 ticked");
  await expect(lacking).toBeChecked();
  await expectFits(page);
});

test("New booking fills the window exactly, and tapping a field never zooms the page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /initial-scale=1, maximum-scale=1,/);
  await page.getByRole("button", { name: "New booking" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New booking" });
  const edges = () => dialog.evaluate((element) => { const { top, bottom } = element.getBoundingClientRect(); return [Math.round(top), Math.round(bottom) - window.innerHeight]; });
  await expect.poll(edges).toEqual([0, 0]);
});

test("the dock's capsule follows a finger and opens the page it is let go on", async ({ page }) => {
  await page.setViewportSize(phoneSize);
  await page.goto("/");
  const dock = page.locator(".control-tabbar"), title = page.getByRole("heading", { level: 1 });
  const middle = async (name: RegExp) => { const box = (await dock.getByRole("button", { name }).boundingBox())!; return [box.x + box.width / 2, box.y + box.height / 2] as const; };
  const away = async (name: RegExp) => { const box = (await page.locator(".calm-tab-pill").boundingBox())!; return Math.abs(box.x + box.width / 2 - (await middle(name))[0]); };
  await expect(title).toHaveText(/tonight/i);
  await page.mouse.move(...await middle(/Today/));
  await page.mouse.down();
  await page.mouse.move(...await middle(/Payments/), { steps: 12 });
  await expect(title).toHaveText(/tonight/i);
  await page.mouse.up();
  await expect(title).toHaveText(/to pay/i);
  await expect.poll(() => away(/Payments/)).toBeLessThan(2);

  // More opens a sheet and stays marked while it is open. Closing it brings the capsule back.
  await dock.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("region", { name: "Workspace options" }).last()).toBeVisible();
  await expect.poll(() => away(/More/)).toBeLessThan(2);
  await page.keyboard.press("Escape");
  await expect.poll(() => away(/Payments/)).toBeLessThan(2);
  await dock.getByRole("button", { name: /Bookings/ }).click();
  await expect(title).toHaveText(/bookings? needs? you/i);
});

test("Today opens the chosen act with its facts, and lists what else needs the venue", async ({ page, browser }) => {
  await page.setViewportSize(computerSize);
  await page.goto("/");
  // A booking on another day that is ready for the venue to sign.
  const show = newShow("Paper Lanterns");
  const tomorrow = new Date(new Date(today() + "T12:00:00Z").getTime() + 86_400_000).toISOString().slice(0, 10);
  const dialog = await fillNewBooking(page, show, { date: tomorrow, start: "20:30", end: "21:20" });
  await dialog.getByRole("button", { name: "Save and email the band" }).click();
  await expect(dialog).toBeHidden();
  const { id } = await booking(page, show);
  const band = await visitor(browser);
  await band.page.goto(await emailedLink(page, "contactLink", id));
  await band.page.getByRole("button", { name: "Add show details" }).click();
  await band.page.getByLabel("Number of sets").fill("1");
  await band.page.getByLabel("Minutes per set").fill("45");
  await band.page.getByLabel("Number of musicians").fill("1");
  await band.page.getByLabel(/I acknowledge/).check();
  await band.page.getByRole("button", { name: "Save show details" }).click();
  await expect(band.page.getByText("Show details saved.")).toBeVisible();
  await band.page.goto(await emailedLink(page, "link", id));
  const form = band.page.locator("form", { has: band.page.getByRole("heading", { name: "Your musician details" }) });
  await fillMusician(form, { name: "Anna Example", email: show.contactEmail.replace("contact", "musician") });
  await form.getByLabel(/I acknowledge/).check();
  await form.getByRole("button", { name: "Register me for this booking" }).click();
  await expect.poll(async () => (await booking(page, show)).members.length).toBe(1);
  await band.close();
  await page.goto("/");

  const needs = page.getByRole("region", { name: /needs you/i });
  await expect(needs.getByRole("listitem").first()).toBeVisible();
  const lineup = page.getByRole("region", { name: "Tonight" });
  // Every act of the night shows its facts at once. The list below leaves them out.
  for (const name of ["Sofie Lund Trio", "After Hours Quartet"]) {
    const act = lineup.getByRole("listitem").filter({ hasText: name });
    await expect(act.locator("dl")).toContainText(/Musicians.*joined.*Contract.*Needs your signature.*Fees/);
    await expect(act.getByRole("link", { name: "Review and sign" })).toBeVisible();
    await expect(needs.getByRole("button", { name })).toHaveCount(0);
  }
  // Choosing another night shows that night, and a free one shows nothing.
  const nights = page.getByRole("group", { name: "Choose a night" });
  await nights.getByRole("button", { name: new RegExp(show.act) }).click();
  await expect(page.locator(".night-line").getByRole("heading", { name: show.act })).toBeVisible();
  await nights.getByRole("button", { name: /: free$/ }).last().click();
  await expect(page.locator(".night-line")).toHaveCount(0);
  await nights.getByRole("button", { name: /^Tonight/ }).click();
  await expectFits(page);
  const row = needs.getByRole("listitem").filter({ hasText: show.act });
  await expect(row.getByRole("link", { name: "Review and sign" })).toBeVisible();
  const act = row.locator(".ledger-act");
  const name = show.act;
  await act.click();
  await expect(page.getByRole("dialog").getByRole("heading", { name }).or(page.locator(".booking-dashboard").getByRole("heading", { name })).first()).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "Running order" }).click();
  await expect(page.locator(".calm-run")).toBeVisible();
});

test("the page behind an open window does not scroll", async ({ page }) => {
  await page.goto("/?view=bookings");
  const open = page.getByRole("button", { name: "New booking" }).first();
  const rootOverflow = () => page.evaluate(() => getComputedStyle(document.documentElement).overflowY);
  // A swipe is stopped before it reaches the page, except on something in the window that can scroll itself.
  const stopped = (tall: boolean) => page.locator("dialog:modal").evaluate((dialog, tall) => {
    const box = dialog.appendChild(document.createElement("div"));
    box.style.cssText = "position: absolute; width: 40px; height: 40px; overflow: auto";
    box.appendChild(document.createElement("p")).style.height = tall ? "400px" : "0";
    if (tall !== box.scrollHeight > 300) throw new Error("The box in this test has the wrong height.");
    const passed = box.dispatchEvent(new Event("touchmove", { bubbles: true, cancelable: true }));
    box.remove();
    return !passed;
  }, tall);
  const before = await rootOverflow();
  expect(before).not.toBe("hidden");
  await open.click();
  await expect(page.getByRole("dialog", { name: "New booking" })).toBeVisible();
  expect(await rootOverflow()).toBe("hidden");
  expect(await stopped(false)).toBe(true);
  expect(await stopped(true)).toBe(false);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog:modal")).toHaveCount(0);
  expect(await rootOverflow()).toBe(before);
});

test("a confirmation is shown clear of the dock and then leaves, and search opens at once", async ({ page, isMobile }) => {
  const problems = watch(page);
  await page.goto("/?view=contracts");
  await page.getByRole("button", { name: "Signing" }).click();
  await page.getByText("Delivery and sync tools").click();
  await page.getByRole("button", { name: "Refresh Stagebook" }).click();
  const message = page.getByRole("status").filter({ hasText: "Stagebook refreshed." });
  await expect(message).toHaveCSS("opacity", "1");
  if (isMobile) {
    const [box, dock] = [await message.boundingBox(), await page.getByRole("navigation", { name: "Main" }).last().boundingBox()];
    expect(box!.y + box!.height).toBeLessThanOrEqual(dock!.y);
  }
  await expect(message).toBeHidden({ timeout: 8000 });
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog", { name: "Workspace search" })).toHaveCSS("animation-name", "none");
  expect(problems).toEqual([]);
});

test("a sheet on a phone is pulled down by its grip, and goes back when it is let go early", async ({ page, isMobile }) => {
  const problems = watch(page);
  await page.goto("/");
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByRole("button", { name: "Show me how" }).locator("visible=true").click();
  const sheet = page.getByRole("dialog", { name: "Show me how" }), grip = page.locator(".calm-sheet-grip");
  await expect(sheet).toBeVisible();
  if (!isMobile) return expect(grip).toBeHidden();
  const top = async () => Math.round((await sheet.boundingBox())!.y);
  const settled = () => sheet.evaluate((dialog) => Promise.all(dialog.getAnimations().map((animation) => animation.finished)).then(() => undefined));
  await settled();
  const rest = await top(), box = (await grip.boundingBox())!, x = box.x + box.width / 2, y = box.y + 10;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 20, { steps: 4 });
  expect(await top()).toBe(rest + 20);
  await page.mouse.up();
  await expect.poll(top).toBe(rest);
  await settled();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + Math.round((await sheet.boundingBox())!.height * 0.5), { steps: 6 });
  await page.mouse.up();
  await expect(sheet).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("a window for one task sits like every other, leaves once and opens again", async ({ page, isMobile }) => {
  const problems = watch(page);
  await page.goto("/");
  const more = page.getByRole("button", { name: "More", exact: true }).first(), box = page.getByRole("dialog", { name: "Password and backup" });
  const open = async () => {
    await more.click();
    await page.getByRole("button", { name: "Password and backup" }).locator("visible=true").click();
    await expect(box).toBeVisible();
  };
  await open();
  await expect(box.getByRole("heading", { name: "Password and backup" })).toBeFocused();
  await expect(page.locator("html")).toHaveAttribute("data-calm-dialog", "open");
  await box.evaluate((dialog) => Promise.all(dialog.getAnimations().map((animation) => animation.finished)).then(() => undefined));
  const place = (await box.boundingBox())!, view = await page.evaluate(() => ({ height: window.innerHeight }));
  if (isMobile) expect(Math.round(place.y + place.height)).toBe(view.height);
  else expect(Math.abs(place.y - (view.height - place.y - place.height))).toBeLessThanOrEqual(2);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await open();
  await box.getByRole("button", { name: "Close" }).click();
  await expect(box).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the calendar on a phone starts with tonight, and earlier shows wait under it", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a computer shows the whole month at once");
  await page.goto("/?view=calendar");
  const list = page.locator(".month-list");
  await expect(list.locator(".row-date small").first()).toHaveText("Tonight");
  const earlier = list.locator(".month-earlier");
  if (await earlier.count()) {
    await expect(earlier.locator(".board-row").first()).toBeHidden();
    await earlier.locator("summary").click();
    await expect(earlier.locator(".board-row").first()).toBeVisible();
  }
});

test("a show looks and reads the same in every list", async ({ page, isMobile }) => {
  const lists: Record<string, string> = { bookings: ".board-ledger", contracts: ".contract-list", ...(isMobile && { calendar: ".month-list" }) };
  const seen: { text: string[]; left: number }[] = [];
  for (const [view, list] of Object.entries(lists)) {
    await page.goto("/?view=" + view);
    const row = page.locator(list + " .board-row", { hasText: "Sofie Lund Trio" }).filter({ hasText: "Tonight" }).first();
    await expect(row).toBeVisible();
    await expect(row.locator(".row-what small")).toHaveText(/^\d\d:\d\d to \d\d:\d\d$/);
    await expect(row.locator(".desk-pill .calm-shape")).toHaveCount(1);
    seen.push({ text: await Promise.all([".row-date", ".row-what", ".desk-pill"].map((part) => row.locator(part).innerText())),
      left: Math.round((await row.locator(".row-date").boundingBox())!.x) });
  }
  for (const place of seen) expect(place).toEqual(seen[0]);
});

test("the slim calendar centres what each night says, and a coming show opens its booking", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the lists of coming and past shows are on the phone's first page");
  await page.goto("/");
  const nights = page.getByRole("group", { name: "Choose a night" });
  await expect(nights.getByRole("button")).toHaveCount(14);
  // Day, number and acts stand in the middle, and the number is at the same height in every cell.
  const off = await nights.getByRole("button").evaluateAll((cells) => cells.map((cell) => {
    const box = cell.getBoundingClientRect();
    const middles = [...cell.children].map((part) => { const own = part.getBoundingClientRect(); return Math.abs(own.x + own.width / 2 - box.x - box.width / 2); });
    const number = cell.querySelector("b")!.getBoundingClientRect();
    return Math.max(...middles, Math.abs(number.y + number.height / 2 - box.y - box.height / 2));
  }));
  expect(Math.max(...off)).toBeLessThan(1);
  const row = page.getByRole("region", { name: /Coming up/ }).getByRole("link").first();
  const name = await row.locator("strong").innerText();
  await row.click();
  await expect(page.locator(".booking-dashboard, dialog").getByRole("heading", { name }).first()).toBeVisible();
});

test("Tax reporting starts with the period, the total and one button", async ({ page }) => {
  await page.goto("/?view=tax-reporting");
  const top = page.locator(".tax-top");
  await expect(top.getByLabel("Payment year")).toBeVisible();
  await expect(top.getByText("Paid out")).toBeVisible();
  await expect(top.getByText("Refunds to reconcile")).toBeVisible();
  await top.getByRole("button", { name: "Prepare upload file" }).click();
  await expect(top.getByRole("group", { name: "Reporting company" })).toBeVisible();
  await top.getByRole("button", { name: "Close and clear CPR" }).click();
  await expect(top.getByRole("group", { name: "Reporting company" })).toHaveCount(0);
  // The long explanation waits until it is asked for.
  const rule = page.getByText("Use the actual amount paid, not the DMF reference.");
  await expect(rule).toBeHidden();
  await page.getByText("Before reporting", { exact: true }).click();
  await expect(rule).toBeVisible();
});

test("contract copies are the latest first, can be searched and open the contract", async ({ page, isMobile }) => {
  await page.route("**/api/workspace**", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    if (data.workspace) data.workspace.contracts = Array.from({ length: 24 }, (_, index) => ({ id: crypto.randomUUID(),
      performer: index === 3 ? "Asta Example" : `Musician ${index}`, date: `2026-0${1 + Math.floor(index / 12)}-${String(10 + index % 12)}`, finalized: true, pdf: true }));
    await route.fulfill({ response, json: data });
  });
  await page.goto("/?view=contracts");
  await page.getByRole("button", { name: "Contract copies" }).click();
  const copies = page.getByRole("region", { name: "Contract copies" }), rows = copies.locator(".show-row");
  await expect(rows).toHaveCount(20);
  await expect(rows.first()).toContainText("Musician 23");
  await copies.getByRole("button", { name: "Show all 24" }).click();
  await expect(rows).toHaveCount(24);
  // On a computer the search stands beside the tabs, in line with the right side of the list.
  const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
  const search = await box(".tabs-bar .board-find"), tabs = await box(".page-tabs"), list = await box(".contract-rows");
  if (!isMobile) {
    expect(Math.abs(search.y - tabs.y)).toBeLessThan(2);
    expect(Math.abs(search.x + search.width - list.x - list.width)).toBeLessThan(2);
  }
  await page.getByRole("searchbox", { name: "Search contracts" }).fill("asta");
  await expect(rows).toHaveCount(1);
  await expectFits(page);
  const [copy] = await Promise.all([page.waitForEvent("popup"), rows.first().click()]);
  await copy.close();
});

test("a musician opens as a profile, and the form is behind Edit musician", async ({ page }) => {
  await page.goto("/?view=musicians");
  await page.locator(".people-list .board-row").first().click();
  const card = page.getByRole("dialog");
  await expect(card.getByRole("list", { name: "Contact" })).toBeVisible();
  await expect(card.getByText("Paid out")).toBeVisible();
  await expect(card.getByLabel("Legal name")).toHaveCount(0);
  await expectFits(page);
  await card.getByRole("button", { name: "Edit musician", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Edit musician" }).getByLabel("Legal name")).toBeVisible();
});

test("opened from the home screen a phone shows a smaller size, in a browser the normal one", async ({ page, isMobile }) => {
  const width = page.viewportSize()!.width;
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New booking" }).first()).toBeVisible();
  expect(await page.evaluate(() => window.innerWidth)).toBe(width);
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.reload();
  await expect(page.getByRole("button", { name: "New booking" }).first()).toBeVisible();
  await expect(page.locator('meta[name="viewport"]')).toHaveCount(isMobile ? 2 : 1);
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(isMobile ? Math.round(width / 0.75) : width);
});

test("the size chosen on a phone stays, on every page, and a computer does not offer it", async ({ page, isMobile }) => {
  const width = page.viewportSize()!.width;
  const wide = () => page.evaluate(() => window.innerWidth);
  const more = async () => {
    await page.locator('.control-tabbar > button[popovertarget], .calm-nav > button[popovertarget]').filter({ visible: true }).click();
    return page.getByRole("radiogroup", { name: "Size" });
  };
  await page.goto("/?view=payments");
  if (!isMobile) return expect(await more()).toHaveCount(0);
  await expect((await more()).getByRole("radio", { name: "Large" })).toBeChecked();
  for (const [name, scale] of [["Small", 0.75], ["Medium", 0.875], ["Large", 1]] as const) {
    if (await page.getByRole("radiogroup", { name: "Size" }).isHidden()) await more();
    await page.getByRole("radiogroup", { name: "Size" }).getByText(name, { exact: true }).locator("..").click();
    await expect.poll(wide).toBe(Math.round(width / scale));
    await expect(page).toHaveURL(/view=payments/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectFits(page);
    await expect((await more()).getByRole("radio", { name })).toBeChecked();
  }
  // The home screen keeps its own size.
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.reload();
  await expect.poll(wide).toBe(Math.round(width / 0.75));
});

test("a booking unfolds smoothly under its row, and the pressed row stays where it is", async ({ page, isMobile }) => {
  test.skip(isMobile, "A phone opens a booking in a window");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?view=bookings");
  const rows = page.locator(".board-ledger .board-row");
  await rows.first().click();
  await expect(page.locator(".row-fold")).toHaveCount(1);
  const moved = await rows.first().evaluate(async (row) => {
    const top = row.getBoundingClientRect().top, fold = document.querySelector(".row-fold")!;
    while (fold.getAnimations().length) await new Promise(requestAnimationFrame);
    const full = fold.getBoundingClientRect().height;
    (row as HTMLElement).click();
    while (!fold.getAnimations().length) await new Promise(requestAnimationFrame);
    const [animation] = fold.getAnimations(), time = Number(animation.effect!.getTiming().duration);
    animation.pause();
    animation.currentTime = time / 3;
    const halfway = fold.getBoundingClientRect().height / full, off = Math.abs(row.getBoundingClientRect().top - top);
    animation.play();
    return { time, halfway, off };
  });
  expect(moved.time).toBeGreaterThan(200);
  expect(moved.halfway).toBeGreaterThan(0.05);
  expect(moved.halfway).toBeLessThan(0.95);
  expect(moved.off).toBeLessThan(2);
  await expect(page.locator(".row-fold")).toHaveCount(0);
});

test("deleted musicians are a choice above the list", async ({ page }) => {
  await page.goto("/?view=musicians");
  const show = page.getByRole("group", { name: "Show musicians" });
  await show.getByRole("button", { name: /^Deleted/ }).click();
  await expect(show.getByRole("button", { name: /^Deleted/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("No deleted musicians.")).toBeVisible();
  await expectFits(page);
});

test("a booking row says its status, who has joined and the fee", async ({ page }) => {
  await page.goto("/?view=bookings");
  const wide = page.viewportSize()!.width >= 1180, ledger = page.locator(".board-ledger"), row = ledger.locator("li").first();
  await expect(row.locator(".ledger-status .desk-pill")).toBeVisible();
  // A phone keeps to the status. A computer adds the four steps, the musicians and the fee.
  await expect(row.locator(".ledger-bar")).toBeVisible({ visible: wide });
  await expect(row.locator(".ledger-fee")).toBeVisible({ visible: wide });
  await expect(row.locator(".ledger-bar i")).toHaveCount(4);
  await expect(row.locator(".ledger-fee")).toContainText(/kr\.|–/);
  // Every month is a card of its own.
  await expect(ledger.locator("> .desk-card")).toHaveCount(await ledger.getByRole("heading", { level: 2 }).count());
  await expectFits(page);
});

test("the artist directory is not offered in the menu or the search", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  const menu = page.getByRole("navigation", { name: "More" }).filter({ visible: true });
  await expect(menu.getByText("Musicians", { exact: true })).toBeVisible();
  await expect(menu.getByText("Artist directory")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Search", exact: true }).first().click();
  await page.keyboard.type("directory");
  await expect(page.getByRole("dialog").getByText("Artist directory")).toHaveCount(0);
});

test("the logo is on the workspace and on the guests' pages, and the emails' copies can be fetched", async ({ page }) => {
  for (const path of ["/", "/register/demo"]) {
    await page.goto(path);
    const box = (await page.getByRole("img", { name: "Stagebook", exact: true }).filter({ visible: true }).first().boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(5, 1);
  }
  for (const name of ["stagebook", "stagebook-dark"]) expect((await page.request.get(`/mail/${name}.png`)).headers()["content-type"]).toBe("image/png");
});

test("the nights on a phone fit their card: no tile is cut off, at the start, after a swipe or at the end", async ({ page, isMobile }) => {
  test.skip(!isMobile, "A computer shows all fourteen at once.");
  await page.goto("/");
  const strip = page.getByRole("group", { name: "Choose a night" });
  await strip.waitFor();
  for (const [width, shown] of [[375, 5], [393, 5], [430, 6], [524, 6]] as const) {
    await page.setViewportSize({ width, height: 844 });
    for (const to of [0, 100, 9999]) {
      await strip.evaluate((element, left) => element.scrollTo({ left, behavior: "instant" }), to);
      await expect.poll(() => strip.evaluate((element) => {
        const edge = element.getBoundingClientRect(), left = edge.left + element.clientLeft, right = left + element.clientWidth;
        const seen = [...element.children].map((tile) => tile.getBoundingClientRect()).filter((tile) => tile.right > left + 1 && tile.left < right - 1);
        return [seen.length, seen.every((tile) => tile.left > left - 1 && tile.right < right + 1)];
      })).toEqual([shown, true]);
    }
  }
});

test("Payment history draws more payments on the way down, and a search looks through all of them", async ({ page }) => {
  await page.route("**/api/workspace**", async (route) => {
    const response = await route.fetch(), view = await response.json();
    if (view.workspace?.payments) view.workspace.payments = Array.from({ length: 200 }, (_, index) => ({ ...view.workspace.payments[0], id: `long-${index}`, name: `Long list ${index}` }));
    await route.fulfill({ response, json: view });
  });
  await page.goto("/?view=payments&tab=history");
  const rows = page.locator(".payment-history-cards > li");
  await expect(page.getByText("200 payment records")).toBeVisible();
  expect(await rows.count()).toBeLessThan(200);
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    expect(await rows.count()).toBe(200);
  }).toPass();
  await page.reload();
  await page.getByRole("searchbox", { name: "Search payments" }).fill("Long list 199");
  await expect(rows).toHaveCount(1);
});

test("a long list of bookings draws more rows on the way down", async ({ page }) => {
  await page.route("**/api/workspace**", async (route) => {
    const response = await route.fetch(), view = await response.json();
    if (view.bookings) view.bookings = Array.from({ length: 200 }, (_, index) => ({ ...view.bookings[0], id: `long-${index}`, act: `Long list ${index}` }));
    await route.fulfill({ response, json: view });
  });
  await page.goto("/?view=bookings");
  const rows = page.locator(".board-ledger .board-row");
  await page.getByRole("group", { name: "Show bookings" }).getByRole("button", { name: /^All/ }).click();
  await expect(page.locator(".calm-board [role=status]").first()).toHaveText("200 bookings shown");
  expect(await rows.count()).toBeLessThan(200);
  // Down to the end, without a stop on the way
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    expect(await rows.count()).toBe(200);
  }).toPass();
  // A search looks through all of them, also the ones not drawn.
  await page.getByRole("searchbox", { name: "Find a booking" }).fill("Long list 199");
  await expect(rows).toHaveCount(1);
});

test("More changes the glass, keeps it after a reload and leaves pages for bands alone", async ({ page }) => {
  const problems = watch(page);
  const html = page.locator("html");
  await page.goto("/");
  for (const glass of ["Smoke", "Fade", "Natural", "Liquid"]) {
    await page.getByRole("button", { name: "More", exact: true }).first().click();
    await page.getByRole("radio", { name: glass }).first().check({ force: true });
    await expect(html).toHaveAttribute("data-glass", glass.toLowerCase());
    await page.reload();
    await expect(html).toHaveAttribute("data-glass", glass.toLowerCase());
  }
  await expect(page.locator(".stage-liquid").first()).toBeVisible();
  await page.goto("/register/demo");
  await expect(html).not.toHaveAttribute("data-glass");
  await page.goto("/");
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByRole("radio", { name: "Standard" }).first().check({ force: true });
  await expect(html).not.toHaveAttribute("data-glass");
  await expect(page.locator(".stage-liquid")).toHaveCount(0);
  expect(problems).toEqual([]);
});
