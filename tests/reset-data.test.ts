import assert from "node:assert/strict";
import test from "node:test";
import { clearOperationalData, empty } from "../lib/model.ts";

test("clearOperationalData keeps venue and login and removes everything else", () => {
  const state = empty();
  state.venue.name = "Blågårds Apotek";
  state.auth = { email: "a@b.dk", passwordHash: "x" };
  state.musicians.push({ id: "m" } as never);
  state.payments.push({ id: "p" } as never);
  state.invites.push({ id: "i" } as never);
  state.bookings = [{ id: "b" } as never];
  state.bookingMail = [{ id: "mail" } as never];
  state.contracts = [{ id: "c" } as never];
  state.attempts = [{ key: "k", at: 1 }];
  clearOperationalData(state);
  assert.equal(state.venue.name, "Blågårds Apotek");
  assert.deepEqual(state.auth, { email: "a@b.dk", passwordHash: "x" });
  assert.deepEqual([state.musicians, state.payments, state.invites], [[], [], []]);
  for (const key of ["bookings", "bookingMail", "contracts", "attempts", "paymentReporting"] as const)
    assert.equal(state[key], undefined);
});
