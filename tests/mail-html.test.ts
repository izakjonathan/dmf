import { bandPicture } from "../lib/band-gradient.ts";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import test from "node:test";
import { changeBooking } from "../lib/booking-changes.ts";
import { bookingReceipt, queueBookingInvitation, type Booking, type BookingMail } from "../lib/bookings.ts";
import { venueConditionsVersion, venueTemplate } from "../lib/contract-conditions.ts";
import { mailHtml } from "../lib/mail-html.ts";
import { empty, type ContractOffer } from "../lib/model.ts";

const origin = "https://stagebook.example.test";
const link = (id: string) => origin + "/b/" + encodeURIComponent(id);
const email = "fictional-contact@example.test";

function fixture() {
  const state = empty();
  Object.assign(state.venue, { name: "The Listening Room", legalName: "Example Venue ApS", address: "Example Street 12, 2200 København N", email: "venue@example.test" });
  const booking: Booking = {
    id: "11111111-1111-4111-8111-111111111111", act: "Tom & Jerry <Trio>", date: "2099-06-08", dueOn: "2099-06-09", expectedMembers: 2,
    contactEmail: email, contactName: "Fictional Contact", contactPhone: "", fee: 320000, paymentType: "Bank transfer", version: 1,
    sourceVersion: 1, slot: { start: "20:00", end: "22:00" }, members: [],
  };
  state.bookings = [booking];
  const offer: ContractOffer = {
    performerEmail: email, performanceDate: booking.date, bookingAct: booking.act, bookedMusicians: 2, fee: 320000, payOn: booking.dueOn,
    start: "20:00", end: "22:00", returnBy: "2099-06-01", specialTerms: "", organizerSigner: "Fictional Venue",
    template: venueTemplate, conditionsVersion: venueConditionsVersion,
    organizer: { name: "The Listening Room", legalName: "Example Venue ApS", address: "Example Street 12", cvr: "12345678", email: "venue@example.test", phone: "" },
  } as ContractOffer;
  state.invites = [{ id: "invite", hash: "fictional", expiresAt: "2099-06-02T00:00:00.000Z", offer }];
  const mail = (kind: BookingMail["kind"], body: string, extra: Partial<BookingMail> = {}): BookingMail => ({
    id: kind, kind, bookingId: booking.id, to: email, subject: "Fictional subject", body, status: "pending", createdAt: "2099-01-01T00:00:00.000Z", ...extra });
  return { state, booking, offer, mail };
}
const last = (state: { bookingMail?: BookingMail[] }) => state.bookingMail!.at(-1)!;
const hrefs = (html: string) => new Set([...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]));

/** Set MAIL_PREVIEW_DIR to write every email as a file to look at. */
function save(name: string, html: string | undefined) {
  const dir = process.env.MAIL_PREVIEW_DIR;
  if (dir && html) { mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/${name}.html`, html); }
  return html;
}

test("every email has a designed version with the same links as its text", () => {
  const { state, booking, offer, mail } = fixture();
  const show = (name: string, letter: BookingMail, attached = false) => {
    const html = save(name, mailHtml(state, letter, { origin, attached }));
    assert.ok(html, name);
    assert.deepEqual(hrefs(html), new Set(letter.body.match(/https:\/\/\S+/g) ?? []), name);
    assert.doesNotMatch(html, /<Trio>|undefined|NaN|Invalid/, name);
    assert.match(html, /src="https:\/\/stagebook\.example\.test\/mail\/stagebook\.png"[^>]*alt="Stagebook"/, name);
    assert.ok(html.includes(`src="https://stagebook.example.test/api/band-picture/${bandPicture(letter.bookingId === booking.id ? { id: booking.id, act: booking.act } : { id: letter.bookingId! })}"`), name);
    return html;
  };

  queueBookingInvitation(state, booking, link);
  const invitation = show("1-invitation", last(state));
  assert.match(invitation, /Tom &amp; Jerry &lt;Trio&gt;/);
  assert.match(invitation, new RegExp(`${link("contact:" + booking.id + ":1")}"[^>]*>Add show details`));
  assert.doesNotMatch(invitation, /3\.200/);

  const url = origin + "/register/" + "a".repeat(64);
  const contract = show("2-contract", mail("contract", "Please review and sign.\n\n" + url + "\n\nSigning deadline: 2099-06-01", { id: "contract:invite" }), true);
  assert.match(contract, /3\.200/);
  assert.match(contract, /1 June 2099/);
  assert.match(contract, /attached as a PDF/);
  show("2b-manual-contract", mail("contract", "Open your private agreement:\n" + url, { id: "manual-contract:invite", bookingId: "other" }));
  booking.members = [{ id: "member", contractId: "invite" } as Booking["members"][number]];
  assert.doesNotMatch(show("3-contract-reminder", mail("reminder", "Please sign.\n\n" + url, { memberId: "member" })), /attached/);
  booking.members = [];
  show("4-booking-reminder", mail("reminder", "Share this booking with the musicians:\n" + link("guest") + "\n\nComplete the show details using your private contact link:\n" + link("contact")));
  show("5-verification", mail("verification", "Open this private link.\n\n" + link("guest") + "?verify=abc\n\nThis link expires in 30 minutes."));
  show("6-approval", mail("approval", "Review the lineup.\n\n" + origin));

  state.contracts = [{ id: "signed", bookingId: booking.id, offer } as NonNullable<typeof state.contracts>[number]];
  bookingReceipt(state, booking.id, state.contracts[0], url);
  show("7-receipt", last(state), true);

  const change = { version: 1, by: "Fictional Booker", reason: "Internal reason", confirmed: true, notify: true };
  changeBooking(state, booking.id, "amendment", { ...change, act: booking.act, date: "2099-06-10", dueOn: "2099-06-11", fee: 350000,
    contactName: "Fictional Contact", contactEmail: email, contactPhone: "" }, link, true);
  const changed = show("8-changed", last(state));
  assert.match(changed, /Previously booked as Tom &amp; Jerry &lt;Trio&gt; on Mon,? 8 June 2099\./);
  assert.doesNotMatch(changed, /Internal reason/);
  changeBooking(state, booking.id, "cancellation", { ...change, version: booking.version }, link, true);
  assert.equal(hrefs(show("9-cancelled", last(state))).size, 0);
});

test("an email without a usable link stays plain text, and foreign links never become buttons", () => {
  const { state, mail } = fixture();
  assert.equal(mailHtml(state, mail("invitation", "Fictional body"), { origin }), undefined);
  assert.equal(mailHtml(state, mail("verification", "Open:\nhttps://stagebook.example.test.evil.example/b/1"), { origin }), undefined);
  assert.equal(mailHtml(state, mail("tariff", origin + "/b/1"), { origin }), undefined);
});

test("emails show the band's own picture once it has one", () => {
  const { state, booking } = fixture();
  booking.photo = "a".repeat(32);
  queueBookingInvitation(state, booking, link);
  const html = mailHtml(state, last(state), { origin });
  assert.ok(html!.includes(`src="${origin}/api/band-picture/${booking.photo}-wide"`));
});
