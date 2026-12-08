import assert from "node:assert/strict";
import test from "node:test";
import { demoEnabled, demoSheets } from "../lib/demo-store.ts";
import { today } from "../lib/model.ts";

test("sign-in-free mode is isolated from Google, Blob and production", (t) => {
  const blockedSettings = ["GOOGLE_SCRIPT_URL", "GOOGLE_SCRIPT_SECRET", "GOOGLE_SPREADSHEET_ID", "BLOB_READ_WRITE_TOKEN", "VERCEL_ENV"];
  for (const key of ["STAGEBOOK_DEMO", ...blockedSettings]) {
    const value = process.env[key];
    t.after(() => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
    delete process.env[key];
  }
  assert.equal(demoEnabled(), false);
  process.env.STAGEBOOK_DEMO = "1";
  assert.equal(demoEnabled(), true);
  for (const key of blockedSettings) {
    process.env[key] = key === "VERCEL_ENV" ? "production" : "configured";
    assert.equal(demoEnabled(), false, key);
    delete process.env[key];
  }
});

test("the test workspace saves bookings once and simulates mail locally", () => {
  const booking = {
    requestId: crypto.randomUUID(), date: today(), act: "Synthetic rehearsal",
    contactName: "Test Contact", contactEmail: "contact@example.test", booker: "Test",
    fee: 10000, ticketPrice: 0,
  };
  const sheets = (action: string, data = {}) => demoSheets(action, data, (id) => "https://stagebook.example.test/b/" + id);
  sheets("createBooking", { booking });
  const retry = sheets("createBooking", { booking });
  assert.ok("state" in retry && retry.state);
  assert.equal(retry.state.bookings?.filter(({ id }) => id === booking.requestId).length, 1);
  assert.equal(retry.state.bookingMail?.find((mail) => mail.bookingId === booking.requestId)?.status, "pending");
  const sent = sheets("syncBookings");
  assert.ok("state" in sent && sent.state);
  assert.equal(sent.state.bookingMail?.find((mail) => mail.bookingId === booking.requestId)?.status, "sent");
  const again = sheets("syncBookings");
  assert.ok("delivery" in again);
  assert.equal(again.delivery.sent, 0);
});
