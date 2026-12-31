import { expect, test } from "@playwright/test";
import { booking, emailedLink, expectFits, fillMusician, fillNewBooking, newShow, phoneSize, startedShow, today, visitor, watch } from "./stagebook";

test("a booking goes from request to payment", async ({ page, browser }) => {
  const problems = watch(page);
  const size = page.viewportSize()!;
  const show = newShow("Night Harbour");
  const musicians = ["Anna Example", "Bo Example"].map((name, index) => ({ name, email: show.contactEmail.replace("contact", "musician" + index) }));
  const [anna, bo] = musicians;

  await test.step("the venue makes the booking", async () => {
    await page.goto("/");
    const dialog = await fillNewBooking(page, show, startedShow());
    await expect(dialog.getByText("3.150 kr. per musician · ticket 80 kr.")).toBeVisible();
    await dialog.getByRole("button", { name: "Save and email the band" }).click();
    await expect(dialog).toBeHidden();
  });
  const { id } = await booking(page, show);

  await test.step("the band adds the show details", async () => {
    const band = await visitor(browser);
    const trouble = watch(band.page);
    await band.page.goto(await emailedLink(page, "contactLink", id));
    await expect(band.page.getByRole("heading", { level: 1, name: show.act })).toBeVisible();
    await band.page.getByRole("button", { name: "Add show details" }).click();
    await band.page.getByLabel("Number of sets").fill("1");
    await band.page.getByLabel("Minutes per set").fill("45");
    await band.page.getByLabel("Number of musicians").fill("2");
    await band.page.getByLabel(/I acknowledge/).check();
    await band.page.getByRole("button", { name: "Save show details" }).click();
    await expect(band.page.getByText("Show details saved.")).toBeVisible();
    await expect(band.page.getByRole("button", { name: "Share the musician link" })).toBeVisible();
    await band.page.getByText("Show a code to scan").click();
    await expect(band.page.getByRole("img", { name: "Code for the musician sign-up link" })).toBeInViewport();
    await expectFits(band.page);
    expect(trouble).toEqual([]);
    await band.close();
  });

  await test.step("both musicians register", async () => {
    const link = await emailedLink(page, "link", id);
    for (const person of musicians) {
      const phone = await visitor(browser);
      const trouble = watch(phone.page);
      await phone.page.goto(link);
      const form = phone.page.locator("form", { has: phone.page.getByRole("heading", { name: "Your musician details" }) });
      await fillMusician(form, person);
      await form.getByLabel(/I acknowledge/).check();
      await form.getByRole("button", { name: "Register me for this booking" }).click();
      await expect(phone.page.getByRole("heading", { name: "You are registered" }).or(phone.page.getByText(/Registration is closed|Need help/)).first()).toBeVisible();
      if (person === anna) await expect(phone.page.getByText("Nothing for you to do right now."), "it is the other musician’s turn").toBeVisible();
      await expect(phone.page.getByText("0000000000"), "bank details stay off the shared page").toHaveCount(0);
      await expectFits(phone.page);
      expect(trouble).toEqual([]);
      await phone.close();
    }
  });

  await test.step("the phone's Today asks for the venue's signature, in the same words as every other page", async () => {
    await page.setViewportSize(phoneSize);
    await page.goto("/");
    const act = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: show.act }) });
    const status = act.locator('[data-kind="you"]').filter({ hasText: "Needs your signature" });
    await expect(status.first()).toBeVisible();
    await expect(act.getByText("Contract not signed")).toHaveCount(0);
    await page.setViewportSize(size);
  });

  await test.step("the venue signs and sends the contracts", async () => {
    await page.goto("/?review=" + id);
    await expect(page.getByRole("heading", { name: show.act })).toBeVisible();
    for (const person of musicians) await expect(page.getByRole("main").getByText(person.email)).toBeVisible();
    await page.locator('[name="signer"]').fill("Sample Venue");
    await page.locator('[name="accepted"]').check();
    await page.locator("form", { has: page.locator('[name="signer"]') }).getByRole("button").last().click();
    // One contract first, then the one that was left out.
    await page.getByRole("group", { name: "Who gets a contract?" }).getByLabel(bo.name).uncheck();
    await page.getByRole("button", { name: "Send 1 contract" }).click();
    await expect(page.getByRole("heading", { name: "Now waiting for 1 signature" })).toBeVisible();
    await expect(page.getByText(`Not sent yet: ${bo.name}.`)).toBeVisible();
    await expect(page.getByText(/Check the terms, then sign for the venue/)).toHaveCount(0);
    await expectFits(page);
    await page.getByRole("button", { name: "Send 1 contract" }).click();
    await expect(page.getByText("The contract is on its way. You can follow the signatures on the booking.", { exact: true })).toBeVisible();
    await expect(page.getByRole("group", { name: "Who gets a contract?" })).toHaveCount(0);
  });
  const { members } = await booking(page, show);

  await test.step("both musicians sign, and the PDF opens", async () => {
    for (const person of musicians) {
      const phone = await visitor(browser);
      const trouble = watch(phone.page);
      const link = await emailedLink(page, "signingLink", id, members.find((member) => member.name === person.name)!.id);
      await phone.page.goto(link);
      await phone.page.getByLabel("Email this contract was sent to").fill(person.email);
      await phone.page.getByLabel("Type your full name").fill("Someone Else");
      await phone.page.getByLabel(/I have read the contract/).check();
      await phone.page.getByRole("button", { name: "Sign contract" }).click();
      await expect(phone.page.getByRole("alert").filter({ hasText: "name on the contract: " + person.name })).toBeVisible();
      await phone.page.getByLabel("Type your full name").fill(person.name.toLowerCase());
      await phone.page.getByRole("button", { name: "Sign contract" }).click();
      await expect(phone.page.getByRole("heading", { level: 1, name: "Signed" })).toBeVisible();
      await expectFits(phone.page);
      const pdf = await phone.page.request.get((await phone.page.getByRole("link", { name: "Open as PDF" }).first().getAttribute("href"))!);
      expect(pdf.ok()).toBe(true);
      expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
      expect(trouble).toEqual([]);
      await phone.close();
    }
  });

  await test.step("on the night, staff confirm that only one of them played", async () => {
    // Tonight is the phone's first page, so the computer borrows a phone's size for this step.
    await page.setViewportSize(phoneSize);
    await page.goto("/");
    const act = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: show.act }) });
    // The act the night is at has its picture on top and is always open. Which act that is depends on the hour the test runs.
    const head = act.getByRole("button", { name: show.act });
    const open = async () => { if (await head.count() && await head.getAttribute("aria-expanded") === "false") await head.click(); };
    await open();
    await page.getByRole("main").getByLabel(/Your name, for the attendance record/).fill("Sample Staff");
    await act.getByLabel(bo.name).uncheck();
    await act.getByLabel("What happened?").fill("Ill");
    await act.getByRole("button", { name: "Confirm 1 of 2 played" }).click();
    await expect(act.getByText("Played", { exact: true })).toBeVisible();
    // Both have signed, and a mistake can still be corrected until the fee is paid.
    await open();
    await act.getByRole("button", { name: "Change attendance" }).click();
    const change = page.getByRole("dialog", { name: "Update attendance" });
    await expect(change.getByLabel(anna.name, { exact: true })).toBeChecked();
    await expect(change.getByLabel(bo.name, { exact: true })).not.toBeChecked();
    await expect(change.getByRole("button", { name: "Did not play" })).toHaveAttribute("aria-pressed", "true");
    await expect(change.getByRole("button", { name: "Confirm 1 of 2 played" })).toBeEnabled();
    await change.getByRole("button", { name: "Close" }).click();
    await page.setViewportSize(size);
  });

  await test.step("only the musician who played can be paid", async () => {
    await page.goto("/?view=payments");
    const card = page.getByRole("region", { name: show.act });
    // An act is folded when the page opens. Pressing it shows who to pay.
    const head = card.getByRole("button", { name: new RegExp("^" + show.act) });
    await expect(head).toHaveAttribute("aria-expanded", "false");
    await expect(card.getByText(anna.name)).toBeHidden();
    await expect(head.getByText("Bank details missing")).toBeVisible();
    await head.click();
    await expect(card.getByText(anna.name)).toBeVisible();
    await expect(card.getByText(bo.name)).toHaveCount(0);
    const tabs = page.getByRole("group", { name: "Views" });
    expect(await tabs.evaluate((row) => row.scrollWidth - row.clientWidth), "every tab fits").toBeLessThanOrEqual(0);
    // The demo keeps no bank details for a new musician, so the card says so before anyone pays, and can ask for them.
    const missing = card.getByRole("group", { name: "Bank details for " + anna.name });
    await expect(missing).toContainText("Bank details missing");
    await missing.getByRole("button", { name: /^Send link/ }).click();
    await expect(missing).toContainText(/Link sent \d/);
    await expect(missing.getByRole("button", { name: /^Send again/ })).toBeVisible();

    // With details on file they are shown first, only when asked for, and gone when hidden.
    await page.route("**/api/bookings?accounts=*", async (route) => {
      const { accounts } = await (await route.fetch()).json();
      await route.fulfill({ json: { accounts: accounts.map((account: object) => ({ ...account, registration: "••••", account: "••••6789", changedSince: "2026-01-05" })) } });
    });
    await page.route("**/api/sensitive", (route) => route.fulfill({ json: { details: { registration: "0000", account: "0000006789" } } }));
    await page.reload();
    await expect(card.getByText("0000006789")).toHaveCount(0);
    await expect(head.getByText("New bank account")).toBeVisible();
    await head.click();
    const name = card.getByRole("button", { name: new RegExp("^" + anna.name) });
    await name.click();
    const payTo = card.getByRole("group", { name: "Payment details for " + anna.name });
    await expect(payTo.getByRole("button", { name: "Copy account: 0000006789" })).toBeVisible();
    await expect(payTo.getByRole("button", { name: "Copy amount: 3.150 kr." })).toBeVisible();
    // Payment and general info are the same boxes, two beside each other, in two groups.
    for (const pair of [payTo.locator(".pay-details > *"), payTo.locator(".fact-row")]) {
      const [left, right] = [(await pair.nth(0).boundingBox())!, (await pair.nth(1).boundingBox())!];
      expect(right.y).toBeCloseTo(left.y, 0);
      expect(right.x).toBeGreaterThan(left.x + left.width - 1);
    }
    await expect(payTo.getByRole("heading")).toHaveText(["Payment info", "General info"]);
    await expect(payTo.getByText("No, this is the first time")).toBeVisible();
    await expect(payTo.getByText("Changed since 5 Jan 2026. Call to check it before you pay.")).toBeVisible();
    // What was copied stays marked.
    await page.evaluate(() => { navigator.clipboard.writeText = async (text) => { document.body.dataset.copied = text; }; });
    const number = payTo.getByRole("button", { name: /^Copy account: / });
    await number.click();
    await expect(number).toHaveAccessibleName(/, copied$/);
    expect(await page.evaluate(() => document.body.dataset.copied)).toBe("0000006789");
    // The warning stands beside Save.
    await card.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Record 3.150 kr. as paid" }).click();
    const record = page.getByRole("dialog", { name: "Record payment" });
    await expect(record.getByRole("alert").filter({ hasText: "has a new bank account" })).toBeVisible();
    await record.getByRole("button", { name: "Close" }).click();
    await expect(record).toBeHidden();
    await card.getByRole("checkbox").uncheck();
    await expectFits(page);
    await name.click();
    await expect(payTo).toHaveCount(0);
    // While the numbers are being fetched their boxes are already in place, so nothing moves when they arrive.
    let arrive = () => {};
    const held = new Promise<void>((resolve) => { arrive = resolve; });
    await page.route("**/api/sensitive", async (route) => { await held; await route.fallback(); });
    await name.click();
    await expect(payTo.getByRole("button", { name: "Copy account: being fetched" })).toBeVisible();
    const before = await payTo.boundingBox();
    arrive();
    await expect(number).toHaveAccessibleName(/0000006789/);
    expect(await payTo.boundingBox()).toEqual(before);
    await name.click();
    // Pressing the name opens the same, without ticking the fee. The contract is one press away.
    await name.click();
    await expect(number).toBeVisible();
    await expect(card.getByRole("checkbox")).not.toBeChecked();
    // It opens as the finished PDF in its own tab.
    const [copy, answer] = await Promise.all([
      page.waitForEvent("popup"),
      page.context().waitForEvent("response", (response) => /\/api\/contracts\/[^/]+\/pdf$/.test(response.url())),
      payTo.getByRole("button", { name: "View contract" }).click(),
    ]);
    expect(answer.headers()["content-type"]).toBe("application/pdf");
    await copy.close();
    await name.click();
    await expect(payTo).toHaveCount(0);
    // An empty answer is said out loud, never shown as nothing.
    await page.route("**/api/sensitive", (route) => route.fulfill({ json: {} }));
    await name.click();
    await expect(card.getByRole("alert")).toContainText("Could not get the payment details");
    await page.unrouteAll({ behavior: "wait" });
    await page.reload();

    await head.click();
    await card.getByRole("checkbox", { name: anna.name + ", paid" }).check();
    await page.getByRole("button", { name: "Record 3.150 kr. as paid" }).click();
    const dialog = page.getByRole("dialog", { name: "Record payment" });
    await expect(dialog.getByRole("alert").filter({ hasText: "Bank details are missing for " + anna.name })).toBeVisible();
    await dialog.getByLabel("Your name").fill("Sample Booker");
    await dialog.getByRole("button", { name: "Save payment" }).click();
    await expect(dialog).toBeHidden();
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: /Not ready yet/ })).toBeVisible();
    await expect(card).toHaveCount(0);
    await page.getByRole("button", { name: "Payment history" }).click();
    await expect(page.getByText(anna.name).first()).toBeVisible();
  });

  await test.step("the booking finishes once the venue says no fee is due for the absent musician", async () => {
    await page.goto("/?booking=" + id);
    const details = page.locator(".booking-dashboard").filter({ hasText: show.act });
    await expect(details.getByRole("heading", { name: "A musician did not play" })).toBeVisible();
    await details.getByLabel("Your name").fill("Sample Booker");
    await details.getByRole("button", { name: "Yes, no fee is due" }).click();
    await expect(details.getByRole("heading", { name: "Complete" })).toBeVisible();
    const steps = details.getByRole("list", { name: "Booking at a glance" });
    await expect(steps.locator("li[data-state=done]")).toHaveCount(4);
    await expect(steps).toContainText("1 of 1 paid");
    // One row per musician, which opens to their contract and payment.
    const person = details.locator(".person-row", { hasText: anna.name });
    await expect(person.getByRole("list")).toHaveCount(0);
    await person.getByRole("button", { expanded: false }).click();
    await expect(person.getByRole("list", { name: "About " + anna.name })).toContainText(/Contract.*Signed.*Show.*Played.*Payment.*Paid/);
    await expectFits(page);
  });

  expect(problems).toEqual([]);
});

test("an unconfirmed booking emails nobody until it is confirmed", async ({ page }) => {
  const show = newShow("Low Tide");
  await page.goto("/");
  const dialog = await fillNewBooking(page, show);
  await expect(dialog.getByText("Not confirmed: nothing is emailed until you confirm.")).toBeVisible();
  await dialog.getByRole("button", { name: "Save as not confirmed" }).click();
  await expect(dialog).toBeHidden();
  const { id } = await booking(page, show);
  const emails = async () => (await (await page.request.get("/api/workspace?desk=1")).text()).includes("invitation:" + id);
  expect(await emails()).toBe(false);

  await page.goto("/?booking=" + id);
  await page.locator(".booking-dashboard").getByRole("button", { name: "Confirm booking" }).first().click();
  await expect.poll(emails).toBe(true);
});

test("New booking shows which nights are taken, and a taken night can still be chosen", async ({ page }) => {
  const problems = watch(page);
  const taken = newShow("Paper Harbour");
  const date = `${Number(today().slice(0, 4)) + 1}-05-14`;
  await page.goto("/");
  const first = await fillNewBooking(page, taken, { date, start: "20:30", end: "21:20" });
  await first.getByRole("button", { name: "Save as not confirmed" }).click();
  await expect(first).toBeHidden();
  await page.goto("/");

  await page.getByRole("button", { name: "New booking" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New booking" });
  await dialog.getByLabel("Act name").fill("Second Act");
  await dialog.getByRole("button", { name: "OK" }).click();
  const field = dialog.getByLabel("Show date"), nights = dialog.getByRole("group", { name: "Nights with shows" });
  await field.fill(date.replace("-14", "-13"));
  await expect(nights.getByRole("button", { name: /13 May: free/ })).toHaveAttribute("aria-pressed", "true");
  await nights.getByRole("button", { name: /13 May: free/ }).focus();
  await page.keyboard.press("ArrowRight");
  const night = nights.getByRole("button", { name: new RegExp(`14 May: .*${taken.act}, not confirmed`) });
  await expect(night).toBeFocused();
  await night.click();
  await expect(field).toHaveValue(date);
  await expect(nights.getByRole("status")).toContainText(`${taken.act} 20:30 to 21:20 (not confirmed)`);
  await expect(dialog.getByRole("button", { name: "OK" })).toBeInViewport({ ratio: 1 });
  await nights.getByRole("button", { name: "Next month" }).click();
  await expect(nights.getByText(/^June/)).toBeVisible();
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog.getByRole("heading", { name: "What time are they on stage?" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("New booking explains what is wrong", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New booking" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New booking" });
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Enter the act’s name to continue.");
  await expect(dialog.getByLabel("Act name")).toBeFocused();
});

test("attendance opens when the show starts", async ({ page }) => {
  const show = newShow("Early Bird");
  await page.goto("/");
  const dialog = await fillNewBooking(page, show, { date: today(), start: "23:59", end: "00:45" });
  await dialog.getByRole("button", { name: "Save and email the band" }).click();
  await expect(dialog).toBeHidden();
  const { id } = await booking(page, show);
  await page.setViewportSize(phoneSize);
  await page.goto("/?calendar=" + id);
  const act = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: show.act }) });
  await expect(act.getByText("Attendance opens at 23:59.")).toBeVisible();
  await expect(act.getByRole("button", { name: /attendance|Confirm/ })).toHaveCount(0);
});

test("New booking warns about a past date and an unclear fee", async ({ page }) => {
  const show = newShow("Old News");
  await page.goto("/");
  const dialog = await fillNewBooking(page, show, { date: "2025-03-14", start: "20:30", end: "21:20" });
  await expect(dialog.getByText(/^Friday,? 14 March 2025$/)).toBeVisible();
  await expect(dialog.getByText("This date is in the past. Check the day and the year.")).toBeVisible();
  await dialog.getByRole("button", { name: "Edit fee" }).click();
  await dialog.locator('[name="fee"]').fill("3,150");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Write the amount like 3.150 or 3.150,50.");
});

test("a booking says each thing once and opens the rest in place", async ({ page }) => {
  await page.goto("/?view=bookings");
  const show = newShow("Clear Details");
  const dialog = await fillNewBooking(page, show);
  await dialog.getByRole("button", { name: "Save and email the band" }).click();
  await expect(dialog).toBeHidden();
  await page.goto(`/?view=bookings&booking=${(await booking(page, show)).id}`);

  const details = page.locator(".booking-dashboard").filter({ hasText: show.act });
  await expect(details.getByRole("list", { name: "Booking at a glance" }).getByRole("listitem")).toHaveCount(4);
  // The same words as in the list: the invitation has not left yet.
  await expect(details.getByText(/^(Sending the invitation|Waiting for the band)/)).toHaveCount(1);
  await expectFits(page);

  const contact = details.getByRole("button", { name: /^Band contact/ });
  await contact.click();
  await expect(contact).toHaveAttribute("aria-expanded", "true");
  await expect(details.getByRole("link", { name: show.contactEmail })).toBeVisible();
  await details.getByRole("button", { name: /^Emails/ }).click();
  await expect(contact).toHaveAttribute("aria-expanded", "false");

  await details.getByRole("button", { name: /^Notes Load in from 18:30/ }).click();
  await details.getByRole("button", { name: "Edit note to the band" }).click();
  await details.getByLabel(/^Notes for the band/).fill("Load in from 17:00");
  await details.getByRole("button", { name: "Save notes" }).click();
  await expect(details.getByRole("button", { name: /^Notes Load in from 17:00/ })).toBeVisible();

  // What is rarely needed is in the menu, and opens as a row at the end.
  await details.getByLabel("More booking actions").click();
  await details.getByRole("button", { name: "Band picture" }).click();
  await expect(details.getByRole("button", { name: "Band picture", expanded: true })).toBeVisible();
});

test("the contract list counts signatures against the whole lineup", async ({ page, browser, isMobile }) => {
  const show = newShow("Half Registered");
  await page.goto("/");
  const dialog = await fillNewBooking(page, show);
  await dialog.getByRole("button", { name: "Save and email the band" }).click();
  await expect(dialog).toBeHidden();
  const { id } = await booking(page, show);
  const row = page.locator(".contract-list .board-row", { hasText: show.act });
  await page.goto("/?view=contracts");
  await expect(row.locator(".row-signed b"), "the band has not said how many are playing").toHaveText("0");

  const band = await visitor(browser);
  await band.page.goto(await emailedLink(page, "contactLink", id));
  await band.page.getByRole("button", { name: "Add show details" }).click();
  await band.page.getByLabel("Number of sets").fill("1");
  await band.page.getByLabel("Minutes per set").fill("45");
  await band.page.getByLabel("Number of musicians").fill("4");
  await band.page.getByLabel(/I acknowledge/).check();
  await band.page.getByRole("button", { name: "Save show details" }).click();
  await expect(band.page.getByText("Show details saved.")).toBeVisible();
  const link = await emailedLink(page, "link", id);
  for (const name of ["Anna Example", "Bo Example"]) {
    await band.page.goto(link);
    const form = band.page.locator("form", { has: band.page.getByRole("heading", { name: "Your musician details" }) });
    await fillMusician(form, { name, email: show.contactEmail.replace("contact", name.slice(0, 2).toLowerCase()) });
    await form.getByLabel(/I acknowledge/).check();
    await form.getByRole("button", { name: "Register me for this booking" }).click();
    await expect(band.page.getByRole("heading", { name: "You are registered" })).toBeVisible();
    await band.page.context().clearCookies();
    await band.page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  }
  await band.close();

  await page.reload();
  await expect(row.locator(".row-signed b")).toHaveText("0/4");
  await row.click();
  await expect(page.getByText("2 musicians have not registered yet.")).toBeVisible();
  // On a phone the contract opens over the list, and closing it goes back to the same place.
  if (isMobile) {
    const sheet = page.getByRole("dialog", { name: show.act });
    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(row).toBeInViewport();
  }
});
