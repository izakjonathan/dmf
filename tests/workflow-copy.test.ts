import { strict as assert } from "node:assert";
import test from "node:test";
import {
  artistNextStep,
  bookingMailStatus,
  venueNextStep,
} from "../lib/workflow-copy.ts";

const booking = { members: [], expectedMembers: 2, artistFirst: true };

test("venue next step distinguishes a band contact, musicians, and staff", () => {
  const waiting = { label: "Waiting for registrations", action: "none" };
  assert.match(
    venueNextStep({ ...booking, workflow: waiting })?.title || "",
    /band contact/,
  );
  assert.match(
    venueNextStep({ ...booking, performance: {}, workflow: waiting })?.title ||
      "",
    /musician registrations/,
  );
  assert.match(
    venueNextStep({
      ...booking,
      workflow: { label: "Ready to confirm", action: "confirm" },
    })?.title || "",
    /staff/,
  );
  assert.equal(
    venueNextStep({
      ...booking,
      workflow: { label: "Complete", action: "none" },
    }),
    null,
  );
  assert.equal(
    venueNextStep({
      ...booking,
      workflow: { label: "Cancelled", action: "none" },
    }),
    null,
  );
});

test("venue guidance preserves the signing order and distinguishes paying from recording", () => {
  const sign = { label: "Ready to sign", action: "sign" };
  assert.match(
    venueNextStep({ ...booking, workflow: sign })?.title || "",
    /countersign/,
  );
  assert.match(
    venueNextStep({ ...booking, artistFirst: false, workflow: sign })?.title ||
      "",
    /sign first/,
  );
  assert.match(
    venueNextStep({
      ...booking,
      workflow: { label: "Ready to pay", action: "pay" },
    })?.detail || "",
    /outside Stagebook/,
  );
});

test("only the band contact is asked to share a link after saving the schedule", () => {
  const base = { hasSchedule: false, registrationClosed: false };
  assert.equal(
    artistNextStep({ ...base, isContact: true }).title,
    "Confirm the schedule and lineup",
  );
  assert.match(
    artistNextStep({ ...base, isContact: true, hasSchedule: true }).detail,
    /not this private booking page/,
  );
  assert.equal(artistNextStep({ ...base }).title, "Register just yourself");
  assert.match(
    artistNextStep({ ...base, registered: true }).detail,
    /signing request/,
  );
  assert.equal(
    artistNextStep({ ...base, registrationClosed: true, isContact: true })
      .title,
    "Registration is closed",
  );
});

test("mail copy distinguishes a queue, a send, a known blocker and an uncertain outcome", () => {
  assert.equal(
    bookingMailStatus({ kind: "invitation", status: "pending" }).label,
    "Queued",
  );
  assert.equal(
    bookingMailStatus({ kind: "invitation", status: "sent" }).label,
    "Sent by Google",
  );
  assert.match(
    bookingMailStatus({
      kind: "contract",
      status: "pending",
      error: "MAIL_ATTACHMENT",
    }).detail || "",
    /DMF PDF/,
  );
  assert.match(
    bookingMailStatus({ kind: "receipt", status: "uncertain" }).detail || "",
    /before resending/,
  );
});
