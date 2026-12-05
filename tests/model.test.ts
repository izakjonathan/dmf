import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import {
  clientWorkspace,
  paymentContractSchema,
  dmfTemplate,
  demoWorkspace,
  isoWeek,
  musicianEditSchema,
  musicianSchema,
  paymentRecord,
  paymentRecords,
  performerSignatureSchema,
  tariff,
  updateMusician,
} from "../lib/model.ts";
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
test("Apps Script produces matching totals and retains account numbers as strings", () => {
  const context = { state: demoWorkspace(), result: null as any };
  context.state.musicians[0].account = "0000000000";
  const script = readFileSync(
    new URL("../public/Code.gs", import.meta.url),
    "utf8",
  );
  runInNewContext(script + "\nresult = rowsFor(state);", context);
  assert.equal(context.result.Musicians[1][10], "0000000000");
  assert.equal(context.result.Payments[1][8], 3150);
  const weekly = context.result.Summary.find(
    (row: unknown[]) => row[0] === "Week",
  );
  assert.equal(weekly[1], isoWeek("2026-11-06"));
  assert.equal(weekly[2], 12600);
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

test("the Apps Script sends once per contract and respects the remaining daily email quota", () => {
  const state = demoWorkspace();
  const [payment, second] = state.payments;
  const mail: object[] = [];
  const properties = new Map<string, string>();
  const props = {
    getProperty: (key: string) => properties.get(key),
    setProperty: (key: string, value: string) => properties.set(key, value),
    deleteProperty: (key: string) => properties.delete(key),
  };
  const makeInvite = (id: string, paymentId: string, recipient: string) => ({
    id,
    paymentId,
    offer: {
      performerEmail: recipient,
      returnBy: "2026-12-01",
      performanceDate: "2026-11-30",
      organizer: state.venue,
    },
  });
  const first = makeInvite("first", payment.id, "artist@example.com");
  const next = makeInvite("next", second.id, "next@example.com");
  const result = runInNewContext(
    readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8") +
      `
      writeWorkbook = () => {};
      const initial = emailContracts({}, state, links, props);
      const retry = emailContracts({}, state, links, props);
      [initial.delivery, retry.delivery];
    `,
    {
      state: { ...state, invites: [first, next] },
      props,
      links: [first, next].map(({ id }) => ({
        id,
        url: "https://dmf-eta.vercel.app/register/" + "a".repeat(64),
      })),
      Utilities: { formatDate: () => "2026-11-11" },
      MailApp: {
        getRemainingDailyQuota: () => Math.max(0, 1 - mail.length),
        sendEmail: (message: object) => mail.push(message),
      },
    },
  );
  assert.equal(mail.length, 1);
  assert.equal(result[0].sent, 1);
  assert.equal(result[0].failed, 1);
  assert.equal(result[1].sent, 1);
  assert.equal(result[1].failed, 1);
  assert.equal(properties.size, 0);
});

test("contract email reports known rejections and allows retry without clearing uncertain sends", () => {
  const state = demoWorkspace();
  const payment = state.payments[0];
  const properties = new Map<string, string>();
  const props = {
    getProperty: (key: string) => properties.get(key),
    setProperty: (key: string, value: string) => properties.set(key, value),
    deleteProperty: (key: string) => properties.delete(key),
  };
  const warnings: string[] = [];
  let failure = "You do not have permission to call MailApp.sendEmail";
  let attempts = 0;
  const invite = {
    id: "first",
    paymentId: payment.id,
    offer: {
      performerEmail: "artist@example.com",
      returnBy: "2026-12-01",
      performanceDate: "2026-11-30",
      organizer: state.venue,
    },
  };
  const context = {
    state: { ...state, invites: [invite] },
    props,
    links: [
      {
        id: invite.id,
        url: "https://dmf-eta.vercel.app/register/" + "a".repeat(64),
      },
    ],
    Utilities: { formatDate: () => "2026-11-11" },
    console: { warn: (message: string) => warnings.push(message) },
    MailApp: {
      getRemainingDailyQuota: () => 1,
      sendEmail: () => {
        attempts++;
        if (failure) throw Error(failure);
      },
    },
  };
  runInNewContext(
    readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8") +
      "\nwriteWorkbook = () => {};",
    context,
  );
  assert.equal(
    runInNewContext(
      "emailContracts({}, state, links, props).delivery.issues[0]",
      context,
    ),
    "MAIL_PERMISSION",
  );
  assert.equal(properties.size, 0);
  failure = "Unexpected transport failure";
  assert.equal(
    runInNewContext(
      "emailContracts({}, state, links, props).delivery.issues[0]",
      context,
    ),
    "MAIL_UNCERTAIN",
  );
  assert.equal(properties.size, 1);
  failure = "";
  assert.equal(
    runInNewContext(
      "emailContracts({}, state, links, props).delivery.issues[0]",
      context,
    ),
    "MAIL_UNCERTAIN",
  );
  assert.equal(attempts, 2);
  assert.ok(warnings.some((message) => message.includes("MAIL_PERMISSION")));
});

test("Sheets sync writes numeric dates, times and DKK while keeping custom formats", () => {
  const state = demoWorkspace();
  state.payments[0].recordedAt = "2026-11-11T23:30:45.000Z";
  let captured: unknown[] = [];
  const requests = runInNewContext(
    readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8") +
      `
      writeWorkbook(book, state);
      output;
    `,
    {
      state,
      book: {
        getSheets: () => [],
        getId: () => "book",
        getSpreadsheetTimeZone: () => "Europe/Copenhagen",
        getSheetByName: (name: string) => ({
          getSheetId: () =>
            [
              "Venue",
              "Musicians",
              "Payments",
              "Summary",
              "Contracts",
              "_Stagebook",
            ].indexOf(name) + 1,
          getMaxRows: () => 1000,
          getLastRow: () => 0,
        }),
      },
      Utilities: {
        Charset: { UTF_8: "UTF-8" },
        base64Encode: (value: string) => Buffer.from(value).toString("base64"),
        formatDate: (_instant: Date, timeZone: string) => {
          assert.equal(timeZone, "Europe/Copenhagen");
          return "2026-11-12T00:30:45.000";
        },
      },
      Sheets: {
        Spreadsheets: {
          get: (_id: string, options: { ranges: string[] }) => {
            assert.ok(options.ranges.includes("Payments!F2:F5"));
            return {
              sheets: [
                {
                  properties: { title: "Payments" },
                  data: [
                    {
                      startRow: 1,
                      startColumn: 5,
                      rowData: [
                        {
                          values: [
                            {
                              userEnteredFormat: {
                                numberFormat: {
                                  type: "DATE",
                                  pattern: "yyyy/mm/dd",
                                },
                              },
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            };
          },
          batchUpdate: (value: { requests: unknown[] }) => {
            captured = value.requests;
          },
        },
      },
      get output() {
        return captured;
      },
    },
  );
  function dateSerial(iso: string) {
    return Date.parse(iso) / 86400000 + 25569;
  }
  const values = requests.find(
    (request: any) => request.updateCells?.range.sheetId === 3,
  ).updateCells.rows[1].values;
  assert.equal(
    values[5].userEnteredValue.numberValue,
    dateSerial("2026-11-06T00:00:00Z"),
  );
  assert.equal(values[7].userEnteredValue.numberValue, 3150);
  assert.equal(
    values[13].userEnteredValue.numberValue,
    dateSerial("2026-11-12T00:30:45Z"),
  );
  const numberFormats = requests
    .filter(
      (request: any) =>
        request.repeatCell?.fields === "userEnteredFormat.numberFormat",
    )
    .map((request: any) => request.repeatCell);
  assert.ok(
    numberFormats.some(
      (request: any) =>
        request.range.sheetId === 3 &&
        request.range.startColumnIndex === 5 &&
        request.range.startRowIndex === 2 &&
        request.cell.userEnteredFormat.numberFormat.pattern === "dd-mm-yyyy",
    ),
  );
  assert.ok(
    !numberFormats.some(
      (request: any) =>
        request.range.sheetId === 3 &&
        request.range.startColumnIndex === 5 &&
        request.range.startRowIndex === 1,
    ),
  );
  assert.ok(
    numberFormats.some(
      (request: any) =>
        request.range.sheetId === 3 &&
        request.range.startColumnIndex === 7 &&
        request.cell.userEnteredFormat.numberFormat.type === "CURRENCY",
    ),
  );
  const conversion = runInNewContext(
    readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8") +
      '\n[sheetValue("21:30",TIME_FORMAT),sheetValue("First working day after performance",DATE_FORMAT),sheetValue("0000")]',
  );
  assert.equal(conversion[0].numberValue, 1290 / 1440);
  assert.equal(
    conversion[1].stringValue,
    "First working day after performance",
  );
  assert.equal(conversion[2].stringValue, "0000");
});

test("artist performance details require yes/no soundcheck and valid times", async () => {
  const { artistPerformanceSchema } = await import("../lib/model.ts");
  const details = {
    start: "21:00",
    end: "00:00",
    soundcheck: "Yes",
    sets: "2",
    minutesPerSet: "45",
    requests: "One vocal microphone",
  };
  const parsed = artistPerformanceSchema.parse(details);
  assert.equal(parsed.sets, 2);
  assert.equal(parsed.minutesPerSet, 45);
  assert.throws(() =>
    artistPerformanceSchema.parse({ ...details, soundcheck: "19:00" }),
  );
  assert.throws(() =>
    artistPerformanceSchema.parse({ ...details, end: details.start }),
  );
  assert.throws(() => artistPerformanceSchema.parse({ ...details, sets: 0 }));
});

test("band payments retain the selected payment type for every member", () => {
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
    paymentType: "Mobilepay",
    reference: "",
    notes: "",
  });
  assert.equal(payments.length, 2);
  assert.ok(
    payments.every((p) => p.paymentType === "Mobilepay" && p.amount === 315000),
  );
});

test("Sheets exports artist performance details and payment method in appended columns", () => {
  const state = demoWorkspace();
  state.musicians[0].performance = {
    start: "21:00",
    end: "00:00",
    soundcheck: "No",
    sets: 2,
    minutesPerSet: 45,
    requests: "Vocal microphone",
  };
  state.payments[0].paymentType = "Cash";
  const tables = runInNewContext(
    readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8") +
      "\nrowsFor(state)",
    { state },
  );
  assert.equal(
    tables.Musicians[1][tables.Musicians[0].indexOf("Soundcheck")],
    "No",
  );
  assert.equal(
    tables.Musicians[1][tables.Musicians[0].indexOf("Starts")],
    "21:00",
  );
  assert.equal(
    tables.Musicians[1][tables.Musicians[0].indexOf("Requests")],
    "Vocal microphone",
  );
  assert.equal(
    tables.Payments[1][tables.Payments[0].indexOf("Payment type")],
    "Cash",
  );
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
    soundcheck: "Yes",
    soundcheckTime: "20:30",
    getIn: "19:30",
    genre: "Folk",
  };
  assert.equal(
    artistPerformanceSubmissionSchema.safeParse({ ...schedule, getIn: "21:00" })
      .success,
    false,
  );
  assert.equal(
    artistPerformanceSubmissionSchema.safeParse({
      ...schedule,
      soundcheckTime: "",
    }).success,
    false,
  );
  assert.equal(
    artistPerformanceSubmissionSchema.safeParse({
      ...schedule,
      soundcheck: "No",
    }).success,
    false,
  );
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
  assert.equal(saved.getIn, "19:30");
  assert.equal(saved.soundcheck, "20:30");
  assert.equal(saved.genre, "Folk");
});

test("original Danish contract attachment checks the exact PDF digest and refuses a changed file", () => {
  const script = readFileSync(
    new URL("../public/Code.gs", import.meta.url),
    "utf8",
  );
  const content = readFileSync(
    new URL("../public/legal/DMF_Standardkontrakt.pdf", import.meta.url),
  );
  let requested = "";
  const attachment = {
    getBytes: () => content,
    setContentType: (type: string) => {
      assert.equal(type, "application/pdf");
      return attachment;
    },
    setName: (name: string) => {
      assert.equal(name, "DMF_Standardkontrakt.pdf");
      return attachment;
    },
  };
  const fetch = (url: string) => {
    requested = url;
    return { getResponseCode: () => 200, getBlob: () => attachment };
  };
  const context = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    UrlFetchApp: { fetch },
    Utilities: {
      DigestAlgorithm: { SHA_256: "SHA_256" },
      computeDigest: () =>
        Array.from(createHash("sha256").update(content).digest()),
    },
  };
  assert.equal(
    runInNewContext(script + "\noriginalDmfAttachment()", context),
    attachment,
  );
  assert.match(requested, /\/legal\/DMF_Standardkontrakt\.pdf$/);
  assert.throws(
    () =>
      runInNewContext(script + "\noriginalDmfAttachment()", {
        ...context,
        Utilities: { ...context.Utilities, computeDigest: () => [0] },
      }),
    /could not be verified/,
  );
});

test("booking tariff warning is non-blocking and matches Apps Script on all rate boundaries", async () => {
  const { tariffWarning } = await import("../lib/model.ts");
  const script = readFileSync(
    new URL("../public/Code.gs", import.meta.url),
    "utf8",
  );
  for (const [date, fee, expected] of [
    ["2026-03-31", 300000, ""],
    [
      "2026-04-01",
      300000,
      "This fee is below DMF's minimum tariff of 3,150 kr per musician.",
    ],
    ["2027-03-31", 315000, ""],
    [
      "2027-04-01",
      315000,
      "This fee is below DMF's minimum tariff of 3,200 kr per musician.",
    ],
    ["2027-04-01", 320000, ""],
  ] as const) {
    assert.equal(tariffWarning(date, fee), expected);
    assert.equal(
      runInNewContext(script + "\ntariffWarning(date,fee)", { date, fee }),
      expected,
    );
  }
});
