import test from "node:test";
import assert from "node:assert/strict";
import { isoWeek, tariff } from "../lib/basics.ts";
import { clientWorkspace, paymentContractSchema, dmfTemplate, demoWorkspace, musicianEditSchema, musicianSchema, paymentRecord, paymentRecords, performerSignatureSchema, updateMusician } from "../lib/model.ts";
test("a payment attaches directly to a registered musician and keeps its band and venue", () => {
  const state = demoWorkspace();
  const musician = state.musicians[0];
  const p = paymentRecord(state, {
    id: crypto.randomUUID(),
    musicianId: musician.id,
    paidOn: "2027-01-02",
    performedOn: "2026-12-31",
    band: "Original band",
    reference: "Bank",
    amount: 315050,
    kind: "Payment",
    notes: "",
  });
  assert.equal(p.venue, state.venue.name);
  assert.equal(p.band, "Original band");
  assert.equal(p.amount, 315050);
  state.payments.push(p);
  assert.throws(() => paymentRecord(state, p), /already recorded/);
  assert.throws(
    () =>
      paymentRecord(state, {
        ...p,
        id: crypto.randomUUID(),
        kind: "Refund",
        amount: 10000000,
      }),
    /exceeds/,
  );
});
test("reports handle ISO week years and the tariff change", () => {
  assert.equal(isoWeek("2027-01-02"), "2026-W53");
  assert.equal(tariff("2027-03-31"), 315000);
  assert.equal(tariff("2027-04-01"), 320000);
});
test("workspace responses omit sensitive account and authentication values", () => {
  const state = demoWorkspace();
  state.auth = { email: "example@example.com", passwordHash: "internal" };
  state.musicians[0].account = "0000000000";
  state.musicians[0].iban = "DK5000400440116243";
  const safe = clientWorkspace(state);
  assert.equal("auth" in safe, false);
  assert.equal("account" in safe.musicians[0], false);
  assert.equal("iban" in safe.musicians[0], false);
});
test("a band payment records the full amount for each member and rejects stale or repeated submissions", () => {
  const state = demoWorkspace();
  const [first, second, third] = state.musicians;
  second.band = "  sofie lund   trio ";
  const input = {
    target: "band",
    id: crypto.randomUUID(),
    memberIds: [first.id, second.id],
    paidOn: "2026-11-11",
    performedOn: "2026-11-11",
    band: first.band,
    reference: "",
    amount: 315000,
    kind: "Payment",
    notes: "",
  };
  assert.throws(
    () => paymentRecords(state, { ...input, memberIds: [first.id, third.id] }),
    /membership changed/,
  );
  assert.equal(state.payments.length, 4);
  const batch = paymentRecords(state, input);
  assert.deepEqual(
    batch.map((payment) => payment.musicianId),
    input.memberIds,
  );
  assert.ok(
    batch.every(
      (payment) => payment.batchId === input.id && payment.band === first.band,
    ),
  );
  assert.equal(new Set(batch.map((payment) => payment.id)).size, 2);
  assert.equal(
    batch.reduce((total, payment) => total + payment.amount, 0),
    630000,
  );
  state.payments.push(...batch);
  assert.throws(() => paymentRecords(state, input), /already recorded/);
  assert.throws(
    () =>
      paymentRecords(state, {
        ...input,
        target: undefined,
        musicianId: first.id,
      }),
    /already recorded/,
  );
});

test("musician edits preserve historical payments and hidden CPR, and reject duplicate emails", () => {
  const state = demoWorkspace();
  const [first, second] = state.musicians;
  first.cpr = "0101010000";
  const edit = musicianEditSchema.parse({
    id: first.id,
    updatedAt: first.updatedAt,
    profile: { ...first, name: "Updated name", band: "New band", cpr: "" },
  });
  assert.match(
    updateMusician(state, {
      ...edit,
      profile: { ...edit.profile, email: second.email },
    }) || "",
    /already registered/,
  );
  assert.equal(updateMusician(state, edit), null);
  assert.equal(state.musicians[0].name, "Updated name");
  assert.equal(state.musicians[0].id, first.id);
  assert.equal(state.musicians[0].cpr, first.cpr);
  assert.equal(state.payments[0].name, first.name);
  assert.equal(state.payments[0].band, first.band);
  assert.match(updateMusician(state, edit) || "", /updated elsewhere/);
});

test("registration accepts either Danish bank details or a normalized IBAN", () => {
  const [profile] = demoWorkspace().musicians;
  assert.equal(musicianSchema.parse(profile).registration, "0000");
  const international = {
    ...profile,
    registration: "",
    account: "",
    iban: "dk50 0040 0440 1162 43",
  };
  const parsed = musicianSchema.parse(international);
  assert.equal(parsed.iban, "DK5000400440116243");
  assert.equal(parsed.registration, "");
  assert.throws(
    () =>
      musicianSchema.parse({ ...international, iban: "DK5000400440116244" }),
    /valid IBAN/,
  );
  assert.throws(
    () => musicianSchema.parse({ ...international, account: "0000000000" }),
    /either IBAN or Danish/,
  );
});

test("payment contract fields require explicit organizer and musician acceptance", () => {
  const terms = {
    returnBy: "2026-12-04",
    start: "22:00",
    end: "00:00",
    sets: "2",
    minutesPerSet: "45",
    organizerSigner: "Organizer Test",
  };
  assert.throws(() => paymentContractSchema.parse(terms), /Confirm/);
  assert.equal(
    paymentContractSchema.parse({ ...terms, accepted: "on" }).sets,
    2,
  );
  assert.throws(
    () =>
      paymentContractSchema.parse({
        ...terms,
        end: terms.start,
        accepted: "on",
      }),
    /different/,
  );
  assert.throws(
    () =>
      performerSignatureSchema.parse({
        name: "Musician Test",
        version: dmfTemplate.version,
      }),
    /Confirm/,
  );
  assert.equal(
    performerSignatureSchema.parse({
      name: "Musician Test",
      accepted: "on",
      version: dmfTemplate.version,
    }).name,
    "Musician Test",
  );
});

test("artist performance details require valid times and sets", async () => {
  const { artistPerformanceSchema } = await import("../lib/model.ts");
  const details = {
    start: "21:00",
    end: "00:00",
    sets: "2",
    minutesPerSet: "45",
    requests: "One vocal microphone",
  };
  const parsed = artistPerformanceSchema.parse(details);
  assert.equal(parsed.sets, 2);
  assert.equal(parsed.minutesPerSet, 45);
  assert.throws(() =>
    artistPerformanceSchema.parse({ ...details, start: "25:00" }),
  );
  assert.throws(() =>
    artistPerformanceSchema.parse({ ...details, end: details.start }),
  );
  assert.throws(() => artistPerformanceSchema.parse({ ...details, sets: 0 }));
});

test("band payments are bank transfers for every member, and other payment types are refused", () => {
  const state = demoWorkspace();
  const members = state.musicians.filter((m) => m.band === "Sofie Lund Trio");
  const payments = paymentRecords(state, {
    id: crypto.randomUUID(),
    target: "band",
    band: "Sofie Lund Trio",
    memberIds: members.map((m) => m.id),
    paidOn: "2026-11-19",
    performedOn: "2026-11-19",
    amount: 315000,
    kind: "Payment",
    paymentType: "Bank transfer",
    reference: "",
    notes: "",
  });
  assert.equal(payments.length, 2);
  assert.ok(
    payments.every((p) => p.paymentType === "Bank transfer" && p.amount === 315000),
  );
  assert.throws(() => paymentRecords(state, {
    id: crypto.randomUUID(), target: "band", band: "Sofie Lund Trio", memberIds: members.map((m) => m.id),
    paidOn: "2026-11-19", performedOn: "2026-11-19", amount: 315000, kind: "Payment",
    paymentType: "Mobilepay", reference: "", notes: "",
  }), /bank transfer only/);
});

test("deleting and restoring a musician preserves history and hides banking data in both lists", async () => {
  const { setMusicianDeleted } = await import("../lib/model.ts");
  const state = demoWorkspace();
  const musician = state.musicians[0];
  const history = JSON.stringify(state.payments);
  state.bookings = [
    {
      id: crypto.randomUUID(),
      date: "2026-11-19",
      act: musician.band,
      contactEmail: musician.email,
      expectedMembers: 1,
      fee: 315000,
      paymentType: "Bank transfer",
      dueOn: "2026-11-20",
      version: 1,
      members: [
        {
          id: crypto.randomUUID(),
          musicianId: musician.id,
          name: musician.name,
          email: musician.email,
        },
      ],
    },
  ];
  const bookings = JSON.stringify(state.bookings);
  const input = { id: musician.id, updatedAt: musician.updatedAt };
  assert.equal(setMusicianDeleted(state, input, true), null);
  assert.ok(musician.deletedAt);
  let client = clientWorkspace(state);
  assert.ok(!client.musicians.some((m) => m.id === musician.id));
  const deleted = client.deletedMusicians.find((m) => m.id === musician.id)!;
  for (const field of ["cpr", "registration", "account", "iban"])
    assert.ok(!(field in deleted));
  assert.equal(JSON.stringify(state.payments), history);
  assert.equal(JSON.stringify(state.bookings), bookings);
  assert.equal(setMusicianDeleted(state, input, true), null);
  assert.equal(
    setMusicianDeleted(
      state,
      { id: musician.id, updatedAt: musician.updatedAt },
      false,
    ),
    null,
  );
  client = clientWorkspace(state);
  assert.ok(client.musicians.some((m) => m.id === musician.id));
  assert.equal(client.deletedMusicians.length, 0);
  assert.equal(state.musicians.length, 4);
});

test("musician deletion rejects stale edits and excludes deleted members from new band payments", async () => {
  const { setMusicianDeleted } = await import("../lib/model.ts");
  const state = demoWorkspace();
  const musician = state.musicians[0];
  assert.match(
    setMusicianDeleted(
      state,
      { id: musician.id, updatedAt: "outdated" },
      true,
    )!,
    /updated elsewhere/,
  );
  assert.equal(musician.deletedAt, undefined);
  const oldMembers = state.musicians
    .filter((m) => m.band === musician.band)
    .map((m) => m.id);
  setMusicianDeleted(
    state,
    { id: musician.id, updatedAt: musician.updatedAt },
    true,
  );
  assert.throws(
    () =>
      paymentRecords(state, {
        id: crypto.randomUUID(),
        target: "band",
        band: musician.band,
        memberIds: oldMembers,
        paidOn: "2026-11-19",
        performedOn: "2026-11-19",
        amount: 315000,
        kind: "Payment",
        notes: "",
        reference: "",
      }),
    /membership changed/,
  );
});

test("technical schedule validates same-day get-in and conditional soundcheck time", async () => {
  const { artistPerformanceSubmissionSchema, contractPerformance } =
    await import("../lib/model.ts");
  const schedule = {
    start: "21:00",
    end: "00:00",
    sets: 2,
    minutesPerSet: 40,
    genre: "Folk",
  };
  assert.equal(
    artistPerformanceSubmissionSchema.safeParse({
      ...schedule,
      genre: "a".repeat(301),
    }).success,
    false,
  );
  const saved = contractPerformance(
    artistPerformanceSubmissionSchema.parse(schedule),
  );
  assert.equal("getIn" in saved, false);
  assert.equal("soundcheck" in saved, false);
  assert.equal(saved.genre, "Folk");
});

test("booking tariff warning follows every rate boundary", async () => {
  const { tariffWarning } = await import("../lib/basics.ts");
  for (const [date, fee, expected] of [
    ["2026-03-31", 300000, ""],
    [
      "2026-04-01",
      300000,
      "This fee is below DMF's minimum tariff of 3.150 kr. per musician.",
    ],
    ["2027-03-31", 315000, ""],
    [
      "2027-04-01",
      315000,
      "This fee is below DMF's minimum tariff of 3.200 kr. per musician.",
    ],
    ["2027-04-01", 320000, ""],
  ] as const) {
    assert.equal(tariffWarning(date, fee), expected);
  }
});
