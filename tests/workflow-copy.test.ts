import { strict as assert } from "node:assert";
import test from "node:test";
import {
  artistNextStep,
  bookingActionLabels,
  bookingDestination,
  bookingMailStatus,
  bookingInvitationProgress,
  venueNextStep,
  workbenchGroups,
} from "../lib/workflow-copy.ts";

const booking = { members: [], expectedMembers: 2, artistFirst: true };

test("venue next step distinguishes a band contact, musicians, and staff", () => {
  const waiting = { label: "Waiting for registrations", action: "none" };
  assert.match(
    venueNextStep({ ...booking, workflow: waiting })?.title || "",
    /Waiting for the band$/,
  );
  assert.match(
    venueNextStep({ ...booking, performance: {}, workflow: waiting })?.title ||
      "",
    /Waiting for 2 musicians to join/,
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
  const sign = { label: "Needs your signature", action: "sign" };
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
    "Sent",
  );
  assert.match(
    bookingMailStatus({
      kind: "contract",
      status: "pending",
      error: "MAIL_ATTACHMENT",
    }).detail || "",
    /contract PDF/,
  );
  assert.match(
    bookingMailStatus({ kind: "receipt", status: "uncertain" }).detail || "",
    /before resending/,
  );
});

test("workbench routes each action to the exact booking, payment queue or contract", () => {
  const view = {
    ...booking,
    id: "booking-1",
    act: "Act one",
    date: "2026-11-25",
    dueOn: "2026-11-27",
  };
  const expected = {
    details: ["blockers", "/?booking=booking-1"],
    confirm: ["venue", "/?booking=booking-1#confirm-performance"],
    issue: ["venue", "/?booking=booking-1"],
    sign: ["venue", "/?review=booking-1"],
    pay: ["venue", "/?bookingPayments=booking-1"],
  } as const;
  for (const [action, [group, href]] of Object.entries(expected)) {
    const [item] = workbenchGroups([
      { ...view, workflow: { label: "Active", action } },
    ]);
    assert.equal(item.group, group);
    assert.equal(item.href, href);
    assert.equal(
      item.cta,
      bookingActionLabels[action as keyof typeof bookingActionLabels],
    );
  }
  assert.equal(
    bookingDestination("one&review=two", "pay"),
    "/?bookingPayments=one%26review%3Dtwo",
  );
});

test("workbench does not push external wait, completed or cancelled work into venue actions", () => {
  const view = {
    ...booking,
    id: "initial",
    act: "Act",
    date: "2026-11-25",
    dueOn: "2026-11-27",
  };
  const entries = workbenchGroups([
    {
      ...view,
      id: "complete",
      workflow: { action: "none", label: "Complete" },
    },
    {
      ...view,
      id: "cancelled",
      workflow: { action: "none", label: "Cancelled" },
    },
    {
      ...view,
      id: "queued",
      workflow: { action: "none", label: "Booked" },
      mail: [{ kind: "invitation", status: "pending" }],
    },
    {
      ...view,
      id: "contact",
      workflow: { action: "none", label: "Waiting for registrations" },
    },
    {
      ...view,
      id: "signed",
      workflow: { action: "none", label: "Waiting for signatures" },
    },
    {
      ...view,
      id: "blocked",
      workflow: {
        action: "details",
        label: "Needs attention",
        reason: "MAIL_PERMISSION",
      },
    },
    {
      ...view,
      id: "show",
      workflow: {
        action: "none",
        label: "Booked",
        reason: "Confirm after the show.",
      },
    },
  ]);
  assert.equal(entries.length, 5);
  const items = Object.fromEntries(
    entries.map((item) => [item.booking.id, item]),
  );
  assert.match(items.queued.title, /Sending the invitation/);
  assert.match(items.contact.title, /Waiting for the band$/);
  assert.match(items.signed.title, /musician signatures/);
  assert.match(items.show.title, /Ready for the show/);
  assert.match(items.blocked.detail, /refused the sender/);
  assert.equal(items.blocked.group, "blockers");
  for (const key of ["queued", "contact", "signed", "show"]) {
    assert.equal(items[key].group, "waiting");
    assert.equal(items[key].cta, null);
  }
});

test("booking handoff reports the newest invitation for the current contact only", () => {
  const stale = { kind: "invitation", status: "superseded" } as const;
  const sent = { kind: "invitation", status: "sent" } as const;
  const queued = { kind: "invitation", status: "pending" } as const;
  assert.equal(bookingInvitationProgress([stale]).label, "No send recorded");
  const latest = bookingInvitationProgress([sent, queued, stale]);
  assert.equal(latest.label, "Queued");
  assert.equal(latest.action, "refresh");
  assert.match(latest.detail, /Refresh to check/);
  const delivered = bookingInvitationProgress([
    queued,
    sent,
    { kind: "contract", status: "failed" },
  ]);
  assert.equal(delivered.label, "Sent");
  assert.equal(delivered.action, "copy");
  assert.match(delivered.detail, /Inbox delivery isn’t confirmed/);
});

test("booking handoff gives a safe recovery action instead of blindly resending", () => {
  const invitation = { kind: "invitation" } as const;
  assert.equal(
    bookingInvitationProgress([{ ...invitation, status: "uncertain" }]).action,
    "copy",
  );
  const rejected = bookingInvitationProgress([
    { ...invitation, status: "failed", error: "MAIL_ADDRESS" },
  ]);
  assert.equal(rejected.action, null);
  assert.match(rejected.detail, /Correct .* email under Change or cancel/);
  const blocked = bookingInvitationProgress([
    { ...invitation, status: "pending", error: "MAIL_PERMISSION" },
  ]);
  assert.equal(blocked.action, "copy");
  assert.match(blocked.detail, /Check the mail settings/);
});
