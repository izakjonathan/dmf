import { expect, type Browser, type Locator, type Page } from "@playwright/test";

/** Today in Copenhagen, which is the day Stagebook goes by. */
export const phoneSize = { width: 390, height: 844 };
export const computerSize = { width: 1440, height: 900 };

export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen" }).format(new Date());

export const unique = () => Math.random().toString(36).slice(2, 8);

export type Show = { act: string; contactEmail: string };
export const newShow = (name: string): Show => {
  const id = unique();
  return { act: `${name} ${id}`, contactEmail: `contact-${id}@example.test` };
};

/** Collects crashes and console errors on a page, so a test can fail on them. */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`${page.url()}: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") problems.push(`${page.url()}: ${message.text()}`); });
  return problems;
}

/** Fails when something on the page sticks out sideways. */
export async function expectFits(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "nothing sticks out sideways").toBeLessThanOrEqual(0);
}

/** A separate visitor, such as a musician on their own phone. */
export async function visitor(browser: Browser) {
  const context = await browser.newContext();
  return { page: await context.newPage(), close: () => context.close() };
}

/** A show that has already started, so attendance is open. Before 6 in the morning that is last night's show. */
export function startedShow() {
  const [date, time] = [today(), new Date().toLocaleTimeString("en-GB", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit" })];
  if (time >= "06:00") return { date, start: "06:00", end: "06:50" };
  const yesterday = new Date(new Date(date + "T12:00:00Z").getTime() - 86_400_000).toISOString().slice(0, 10);
  return { date: yesterday, start: "20:30", end: "21:20" };
}

/** Answers the seven New booking questions and stops at the review. */
export async function fillNewBooking(page: Page, show: Show, when = { date: today(), start: "20:30", end: "21:20" }) {
  await page.getByRole("button", { name: "New booking" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New booking" });
  const next = async () => dialog.getByRole("button", { name: /^(OK|Skip)$/ }).click();
  const answers: [string, string][][] = [
    [["act", show.act]],
    [["date", when.date]],
    [["start", when.start], ["end", when.end]],
    [["contactName", "Sample Contact"], ["contactEmail", show.contactEmail]],
    [["fee", "3.150"], ["ticketPrice", "80"]],
    [["venueNotes", "Load in from 18:30"]],
    [["booker", "Sample Booker"]],
  ];
  for (const fields of answers) {
    for (const [name, value] of fields) await dialog.locator(`[name="${name}"]`).fill(value);
    await next();
  }
  await expect(dialog.getByRole("heading", { name: "Review booking" })).toBeVisible();
  return dialog;
}

type Links = "contactLink" | "link" | "signingLink";
type View = { id: string; act: string; members: { id: string; name: string }[] };

/** The booking as the control center loads it. */
export async function booking(page: Page, show: Show): Promise<View> {
  const response = await page.request.get("/api/workspace?desk=1");
  expect(response.ok()).toBe(true);
  const found = findBooking(await response.json(), show.act);
  expect(found, `${show.act} is saved`).toBeTruthy();
  return found!;
}
function findBooking(data: { bookings?: View[] }, act: string) {
  return data.bookings?.find((entry) => entry.act === act);
}

/** The private links go out by email, which the demo only simulates, so the test asks for the same link here. */
export async function emailedLink(page: Page, action: Links, id: string, memberId?: string): Promise<string> {
  const response = await page.request.post("/api/bookings", {
    headers: { origin: new URL(page.url()).origin },
    data: { action, id, ...(memberId && { data: { memberId } }) },
  });
  const result = await response.json();
  expect(response.ok(), JSON.stringify(result)).toBe(true);
  return result.link;
}

/** Goes through the steps of the musician's form and stops at the last one, before the privacy notice is accepted. */
export async function fillMusician(form: Locator, person: { name: string; email: string }) {
  const next = () => form.getByRole("button", { name: "Continue" }).click();
  await form.getByLabel("Legal name").fill(person.name);
  await form.getByLabel("Email").fill(person.email);
  await form.getByLabel("Full address").fill("Sample Street 1, 2200 Copenhagen");
  await next();
  await form.getByLabel("CPR number").fill("010190-1234"); // made up
  await form.getByLabel("Bank registration number").fill("0000");
  await form.getByLabel("Bank account number").fill("0000000000");
  await next();
  await expect(form.getByRole("heading", { name: "Check and send" })).toBeVisible();
}
