import * as conditions from "../lib/contract-conditions.ts";
import * as contractDocument from "../lib/contract-document.ts";
import * as workspaceMail from "../lib/workspace-db-mail.ts";
import { withConflictRetry } from "../lib/conflict-retry.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";
import ts from "typescript";
import * as model from "../lib/model.ts";
import * as bandPhotos from "../lib/band-photo.ts";
import * as backgroundPictures from "../lib/background-picture.ts";
import sharp from "sharp";
import * as bandPictures from "../lib/band-gradient.ts";
import * as privacy from "../lib/privacy.ts";
import * as basics from "../lib/basics.ts";
import * as appVersion from "../lib/app-version.ts";
import * as bookingBasics from "../lib/booking-basics.ts";
import * as changeRules from "../lib/booking-change-rules.ts";
import { privacyNoticeVersion } from "../lib/privacy-notice.ts";
import * as paymentReporting from "../lib/payment-reporting.ts";
import * as bookingChanges from "../lib/booking-changes.ts";
import * as bookingModel from "../lib/bookings.ts";
import * as bankRequests from "../lib/bank-request.ts";
import { bookingInvitationProgress } from "../lib/workflow-copy.ts";
import { demoOperation } from "../lib/demo-store.ts";
import * as calendarView from "../lib/calendar-view.ts";
import * as civilDate from "../lib/civil-date.ts";
import { setClock, startClock, lateEvening } from "./show-clock.ts";
startClock();

test("booking API completes registration, signatures, attendance and payment without exposing another musician's bank details", async () => {
  let state = model.demoWorkspace();
  const contact = state.musicians[0];
  const musician = state.musicians[1];
  contact.email = "played@example.test";
  musician.email = "absent@example.test";
  const bookingId = crypto.randomUUID();
  const bookingToken = "a".repeat(64);
  let administrator = true;
  // From here on, emails go to this in-memory outbox instead of being marked as sent.
  let outbox: { to: string; body: string }[] | undefined;
  const store = { get state() { return state; }, set state(next) { state = next; } };
  let connected = true;
  let workspaceReads = 0;
  let metadataReads = 0;
  let contractAuditFailure = false;
  let auditViews = 0;
  state.bookings = [
    {
      id: bookingId,
      date: basics.today(),
      act: "Sofie Lund Trio",
      contactEmail: contact.email,
      expectedMembers: 2,
      fee: 315000,
      dueOn: basics.today(),
      paymentType: "Bank transfer",
      version: 1,
      members: [],
    },
  ];
  const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");
  class RequestError extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  }
  const receiptTokenFor = (id: string) => hash("receipt:" + id);
  const server = {
    withConflictRetry,
    configured: () => connected,
    demoEnabled: () => false,
    appOrigin: () => "https://dmf-eta.vercel.app",
    metadata: async () => {
      metadataReads++;
      return { initialized: Boolean(state.auth) };
    },
    admin: async () => {
      if (!administrator) throw new RequestError("Sign in", 401);
    },
    sameOrigin: (req: Request) => {
      assert.equal(req.headers.get("origin"), "https://example.com");
    },
    bookingToken: (id: string) => id === bookingId ? bookingToken : hash(id),
    bookingTokenMatches: (id: string, raw: string) => server.bookingToken(id) === raw,
    bookingContractToken: (id: string) => hash("sign:" + id),
    bookingSigningCredentials: (id: string) => ({
      hash: hash(hash("sign:" + id)),
      url: "https://dmf-eta.vercel.app/register/" + hash("sign:" + id),
    }),
    bookingReceiptUrl: (id: string) =>
      "https://dmf-eta.vercel.app/register/" +
      receiptTokenFor(id) +
      "?receipt=1",
    token: () => hash(crypto.randomUUID()),
    hash,
    equals: (a: string, b: string) => a === b,
    RequestError,
    readState: async () => {
      workspaceReads++;
      return structuredClone(state);
    },
    workspaceOperation: async (action: string, options?: { id?: string; ifRevision?: number }) => {
      if (action === "createBooking")
        return demoOperation(action, options!, (id) => "https://dmf-eta.vercel.app/b/" + server.bookingToken(id), store);
      if (action === "read") {
        return options?.ifRevision === state.revision
          ? { unchanged: true }
          : { state: structuredClone(state) };
      }
      if (action === "contractView") {
        if (contractAuditFailure) throw new RequestError("Audit could not be saved", 503);
        const contract = state.contracts?.find((item) => item.id === options?.id);
        if (contract) auditViews++;
        return { contract: structuredClone(contract ?? null) };
      }
      if (action === "auditView") {
        auditViews++;
        return { ok: true };
      }
      if (action === "sensitiveView") {
        const id = (options as { musicianId?: string } | undefined)?.musicianId;
        const entry = state.musicians.find((m) => m.id === id);
        return {
          records: entry ? [{ account: "••••" + entry.account.slice(-4) }] : [],
        };
      }
      throw Error("Unexpected operation: " + action);
    },
    writeState: async (next: typeof state) => {
      assert.equal(next.revision, state.revision);
      state = structuredClone({ ...next, revision: next.revision + 1 });
      return structuredClone(state);
    },
    dispatchBookingMail: async () => {
      if (outbox) {
        const queued = new Set((state.bookingMail || []).filter((mail) => mail.status === "pending").map((mail) => mail.id));
        const result = demoOperation("bookingMail", {}, () => "", store);
        outbox.push(...state.bookingMail!.filter((mail) => mail.status === "sent" && queued.has(mail.id))
          .map(({ to, body }) => ({ to, body })));
        return result as { state: typeof state; delivery: { sent: number; failed: number } };
      }
      for (const mail of state.bookingMail || [])
        if (mail.status === "pending") {
          mail.status = "sent";
          mail.sentAt = new Date().toISOString();
        }
      state.revision++;
      return {
        state: structuredClone(state),
        delivery: { sent: 1, failed: 0 },
      };
    },
    json: (body: unknown, status = 200, headers?: Record<string, string>) => Response.json(body, { status, headers }),
    fail: (error: any) =>
      Response.json({ error: error.message }, { status: error.status || 400 }),
    paymentSigningPath: (invite: any) =>
      "/register/" + hash("sign:" + invite.id),
    findInvite: (current: typeof state, raw: string) => {
      const invite = current.invites.find(
        (i) => i.hash === hash(raw) && !i.revoked,
      );
      if (!invite) throw new RequestError("Invalid invite");
      return invite;
    },
  };
  function route(path: string): any {
    const code = ts.transpileModule(
      readFileSync(new URL(path, import.meta.url), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText;
    const exports = {};
    runInNewContext(code, {
      exports,
      require: (name: string) => {
        if (name === "@/lib/server") return server;
        if (name === "@/lib/model") return model;
        if (name === "@/lib/app-version") return appVersion;
        if (name === "@/lib/basics" || name === "./basics") return basics;
        if (name === "@/lib/booking-basics" || name === "./booking-basics") return bookingBasics;
        if (name === "@/lib/booking-change-rules" || name === "./booking-change-rules") return changeRules;
        if (name === "@/lib/band-gradient") return bandPictures;
        if (name === "@/lib/band-photo") return bandPhotos;
        if (name === "@/lib/background-picture") return backgroundPictures;
        if (name === "@/lib/privacy") return privacy;
        if (name === "@/lib/calendar-view") return calendarView;
        if (name === "@/lib/civil-date") return civilDate;
        if (name === "@/lib/public-limits") return { limitPublic: async () => undefined };
        if (name === "@/lib/payment-reporting") return paymentReporting;
        if (name === "@/lib/workspace-db-mail" || name === "./workspace-db-mail") return workspaceMail;
        if (name === "@/lib/booking-changes") return bookingChanges;
        if (name === "@/lib/bank-request") return bankRequests;
        if (name === "@/lib/bookings" || name === "./bookings") return bookingModel;
        if (name === "./model") return model;
        if (name === "./server") return server;
        if (name === "@/lib/contract-conditions") return conditions;
        if (name === "@/lib/contract-document") return contractDocument;
        if (name === "@/lib/contract-access") return route("../lib/contract-access.ts");
        if (name === "./demo-store") return { publicTestEnabled: () => false };
        if (name === "@/lib/workspace-view") return route("../lib/workspace-view.ts");
        if (name === "zod")
          return { z: (model.venueSchema as any)._def ? requireZod : null };
        throw Error(name);
      },
      crypto,
      process: { env: {} },
      Buffer,
      URL,
      Response,
      Date,
      console,
    });
    return exports;
  }
  const { z: requireZod } = await import("zod");
  const artist = route("../app/api/bookings/[token]/route.ts");
  const owner = route("../app/api/bookings/route.ts");
  const workspace = route("../app/api/workspace/route.ts");
  const desk = (tag?: string) => workspace.GET(new Request("https://example.com/api/workspace?desk=1", {
    headers: tag ? { "If-None-Match": tag } : undefined,
  }));
  connected = false;
  assert.equal((await desk()).status, 503);
  assert.equal(workspaceReads + metadataReads, 0);
  connected = true;
  administrator = false;
  assert.deepEqual(await (await desk()).json(), { mode: "setup" });
  state.auth = { email: "private-admin@example.test", passwordHash: "internal-auth-secret" };
  assert.deepEqual(await (await desk()).json(), { mode: "login" });
  assert.equal(workspaceReads, 0);
  assert.equal(metadataReads, 2);
  administrator = true;
  const start = await desk();
  const projection = await start.json();
  assert.equal(projection.mode, "app");
  assert.equal(projection.workspace.revision, state.revision);
  assert.equal(projection.bookings[0].id, bookingId);
  assert.equal(projection.bookings[0].link, "/b/" + bookingToken);
  assert.ok(!JSON.stringify(projection).includes(state.auth.passwordHash));
  assert.equal(workspaceReads, 1);
  assert.equal(metadataReads, 2);
  const tag = start.headers.get("etag");
  assert.ok(tag);
  const unchanged = await desk(tag);
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.headers.get("cache-control"), "private, no-store");
  assert.equal(unchanged.headers.get(appVersion.versionHeader), appVersion.builtVersion);
  assert.equal(await unchanged.text(), "");
  administrator = false;
  assert.deepEqual(await (await desk(tag)).json(), { mode: "login" });
  administrator = true;
  state.revision++;
  const changed = await desk(tag);
  assert.equal(changed.status, 200);
  assert.notEqual(changed.headers.get("etag"), tag);
  assert.equal((await changed.json()).workspace.revision, state.revision);
  delete state.auth;
  const approval = route("../app/api/booking-approval/route.ts");
  const signing = route("../app/api/register/[token]/route.ts");
  const context = { params: Promise.resolve({ token: bookingToken }) };
  const post = (body: unknown, url = "https://example.com/api/bookings") =>
    new Request(url, {
      method: "POST",
      headers: {
        origin: "https://example.com",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  const approve = (action: "review" | "sign", extra = {}) =>
    post({ action, id: bookingId, timestamp: Date.now(), ...extra }, "https://example.com/api/booking-approval");
  const recordAttendance = () => owner.POST(post({
    action: "attendance", id: bookingId,
    data: { by: "Night Employee", note: "", members: state.bookings![0].members.map(({ id }) => ({ id, status: "played" })) },
  }));
  const pay = (memberIds: string[]) => owner.POST(post({
    action: "paid", data: { members: memberIds.map((memberId) => ({ bookingId, memberId })), by: "Venue Owner", paidOn: basics.today() },
  }));
  // Nobody who played can be paid before both signatures are in.
  const assertNotPayable = async () => {
    const before = state.payments.length;
    for (const member of state.bookings![0].members.filter((entry) => entry.attendance !== "absent"))
      assert.equal((await pay([member.id])).status, 400);
    assert.equal(state.payments.length, before);
  };
  const overview = () => bookingModel.bookingOverview(state)[0];
  const relativeDay = (days: number) => {
    const day = new Date(basics.today() + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() + days);
    return day.toISOString().slice(0, 10);
  };
  const prior = state.bookings![0].date;
  const artistUrl = "https://example.com/api/bookings/" + bookingToken;
  state.bookings![0].date = relativeDay(-6);
  assert.equal((await artist.GET(new Request(artistUrl), context)).status, 200);
  state.bookings![0].date = relativeDay(-7);
  const revisionBeforeExpiry = state.revision;
  const expiredContact = { params: Promise.resolve({ token: server.bookingToken(bookingModel.contactBookingId(state.bookings![0])) }) };
  for (const ctx of [context, expiredContact]) {
    assert.equal((await artist.GET(new Request(artistUrl), ctx)).status, 410);
    assert.equal((await artist.GET(new Request(artistUrl + "?verify=" + "f".repeat(64)), ctx)).status, 410);
    for (const action of ["verify", "register", "act"]) assert.equal((await artist.POST(post({ action }), ctx)).status, 410);
  }
  for (const action of ["link", "contactLink", "resendInvitation"])
    assert.equal((await owner.POST(post({ action, id: bookingId }))).status, 410);
  assert.equal(state.revision, revisionBeforeExpiry);
  const expiredProjection = await (await owner.GET(new Request("https://example.com/api/bookings"))).json();
  assert.equal(expiredProjection.bookings[0].registrationExpired, true);
  assert.equal(expiredProjection.bookings[0].link, undefined);
  assert.equal(expiredProjection.bookings[0].contactLink, undefined);
  state.bookings![0].date = prior;
  const publicResult = await (
    await artist.GET(
      new Request("https://example.com/api/bookings/" + bookingToken),
      context,
    )
  ).json();
  assert.equal(publicResult.profile, undefined);
  assert.equal(publicResult.booking.picture, bandPictures.bandPicture({ id: bookingId, act: state.bookings![0].act }));
  assert.ok(!JSON.stringify(publicResult).includes(bookingId));
  assert.equal(publicResult.email, undefined);
  // Venue notes can be set and cleared without reopening the booking, and show on the band page.
  const versionBeforeNotes = state.bookings![0].version;
  assert.equal((await owner.POST(post({ action: "venueNotes", id: bookingId, data: { venueNotes: "  Load in by the back door.  " } }))).status, 200);
  assert.equal(state.bookings![0].venueNotes, "Load in by the back door.");
  assert.equal(state.bookings![0].version, versionBeforeNotes);
  const withNotes = await (await artist.GET(new Request(artistUrl), context)).json();
  assert.equal(withNotes.booking.venueNotes, "Load in by the back door.");
  assert.equal((await owner.POST(post({ action: "venueNotes", id: bookingId, data: { venueNotes: "x".repeat(1001) } }))).status, 400);
  assert.equal((await owner.POST(post({ action: "venueNotes", id: bookingId, data: { venueNotes: "" } }))).status, 200);
  assert.equal(state.bookings![0].venueNotes, undefined);
  // The shared booking link can add a new musician, but never touches an existing one.
  const beforeDirectRegistration = structuredClone(state);
  const anonymous = await artist.POST(post({
    action: "register", privacyAcknowledged: "on",
    profile: { ...contact, preferredPaymentType: "Bank transfer" },
  }), context);
  assert.equal(anonymous.status, 409);
  assert.equal(state.bookings![0].members.length, 0);
  assert.deepEqual(state.musicians, beforeDirectRegistration.musicians);
  // A person living in Denmark must give a CPR number: fees are reported to SKAT on it.
  const newcomerProfile = { ...contact, id: undefined, sensitiveRef: undefined, cprOnFile: undefined, email: "new.player@example.test", name: "New Player", preferredPaymentType: "Bank transfer" };
  const withoutCpr = await artist.POST(post({ action: "register", privacyAcknowledged: "on", profile: newcomerProfile }), context);
  assert.equal(withoutCpr.status, 400);
  assert.match((await withoutCpr.json()).error, /CPR/);
  assert.equal(state.bookings![0].members.length, 0);
  const newcomer = await artist.POST(post({
    action: "register", privacyAcknowledged: "on",
    profile: { ...newcomerProfile, cpr: "010190-1234", gender: "Prefer not to say" },
  }), context);
  assert.equal(newcomer.status, 200);
  assert.equal(state.bookings![0].members.length, 1);
  assert.equal(state.bookings![0].members[0].email, "new.player@example.test");
  const repeat = await artist.POST(post({
    action: "register", privacyAcknowledged: "on",
    profile: { ...contact, id: undefined, email: "new.player@example.test", name: "Someone Else", preferredPaymentType: "Bank transfer" },
  }), context);
  assert.equal(repeat.status, 409);
  assert.equal(state.bookings![0].members[0].name, "New Player");
  state = structuredClone(beforeDirectRegistration);
  function seedPersonalLink(email: string) {
    const verification = createHash("sha256").update(crypto.randomUUID()).digest("hex");
    (state.bookingVerifications ??= []).push({
      id: crypto.randomUUID(), bookingId: state.bookings![0].id, email,
      hash: hash(verification), expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    return verification;
  }
  const personal = seedPersonalLink(contact.email);
  const unrelatedBooking = { ...state.bookings![0], id: crypto.randomUUID(), members: [] };
  state.bookings!.push(unrelatedBooking);
  const unrelatedToken = server.bookingToken(unrelatedBooking.id);
  const unrelatedContext = { params: Promise.resolve({ token: unrelatedToken }) };
  assert.equal((await artist.GET(new Request("https://example.com/api/bookings/" + unrelatedToken + "?verify=" + personal), unrelatedContext)).status, 403);
  state.bookings!.pop();
  const unchecked = await artist.POST(post({ action: "register", verification: personal, profile: contact }), context);
  assert.equal(unchecked.status, 400);
  assert.match((await unchecked.json()).error, /privacy notice/i);
  assert.equal(state.bookings![0].members.length, 0);
  const registerFromVerifiedEmail = (verification: string) => artist.POST(post({
    action: "register", verification, privacyAcknowledged: "on",
    profile: { ...contact, preferredPaymentType: "Bank transfer" },
  }), context);
  const submittedFromLink = await registerFromVerifiedEmail(personal);
  assert.equal(submittedFromLink.status, 200);
  assert.equal(state.bookings![0].members[0].musicianId, contact.id);
  assert.equal((await submittedFromLink.json()).profile, undefined);
  assert.equal((await registerFromVerifiedEmail(personal)).status, 403);
  const shared = await (
    await artist.GET(
      new Request("https://example.com/api/bookings/" + bookingToken),
      context,
    )
  ).json();
  assert.equal(shared.profile, undefined);
  assert.equal(shared.email, undefined);
  const directAct = await artist.POST(
    post({
      action: "act",
      privacyAcknowledged: "on",
      performance: {
        start: "21:00",
        end: "00:00",
        sets: 2,
        minutesPerSet: 45,
        soundcheck: "Yes",
        soundcheckTime: "20:00",
        requests: "Microphone",
      },
      expectedMembers: 2,
      fee: 315000,
    }),
    context,
  );
  assert.equal(directAct.status, 403);
  const privateToken = server.bookingToken(
    bookingModel.contactBookingId(state.bookings![0]),
  );
  const privateAct = await artist.POST(
    post({
      action: "act",
      privacyAcknowledged: "on",
      performance: {
        start: "21:00",
        end: "00:00",
        sets: 2,
        minutesPerSet: 45,
        soundcheck: "Yes",
        soundcheckTime: "20:00",
      },
      expectedMembers: 2,
      fee: 315000,
    }),
    { params: Promise.resolve({ token: privateToken }) },
  );
  assert.equal(privateAct.status, 200);
  // The missing performer can still register on day six. Once the lineup is saved,
  // the link shows progress and the registration deadline blocks further edits.
  state.bookings![0].date = relativeDay(-6);
  const lastRegistration = await artist.POST(post({
    action: "register", privacyAcknowledged: "on", verification: seedPersonalLink(musician.email),
    profile: { ...musician, preferredPaymentType: "Bank transfer" },
  }), context);
  assert.equal(lastRegistration.status, 200);
  assert.equal((await lastRegistration.json()).booking.registrationExpired, true);
  assert.equal(state.bookings![0].members.length, 2);
  const completedLineup = await artist.GET(new Request(artistUrl), context);
  assert.equal(completedLineup.status, 200);
  assert.equal((await completedLineup.json()).booking.registrationExpired, true);
  assert.equal((await artist.POST(post({ action: "register" }), context)).status, 410);
  state = beforeDirectRegistration;
  const proofs = new Map<string, string>();
  for (const person of [contact, musician]) {
    const response = await artist.POST(
      post({ action: "verify", email: person.email }),
      context,
    );
    assert.equal(response.status, 200);
    const mail = state
      .bookingMail!.filter(
        (m) => m.kind === "verification" && m.to === person.email,
      )
      .at(-1)!;
    const proof = mail.body.match(/verify=([a-f0-9]{64})/)![1];
    proofs.set(person.email, proof);
    const verified = await (
      await artist.GET(
        new Request(
          "https://example.com/api/bookings/" +
            bookingToken +
            "?verify=" +
            proof,
        ),
        context,
      )
    ).json();
    assert.equal(verified.profile.email, person.email);
    assert.equal(verified.profile.account, undefined);
    assert.equal(verified.masked.account, "••••" + person.account.slice(-4));
    assert.equal(verified.profile.cpr, undefined);
    const submitted = await artist.POST(
      post({
        action: "register",
        privacyAcknowledged: "on",
        verification: proof,
        profile: { ...person, preferredPaymentType: "Bank transfer" },
      }),
      context,
    );
    assert.equal(submitted.status, 200);
  }
  const schedule = {
    start: "21:00",
    end: "00:00",
    sets: 2,
    minutesPerSet: 45,
    soundcheck: "Yes",
    soundcheckTime: "20:00",
    requests: "Microphone",
  };
  const unauthorisedAct = await artist.POST(
    post({
      action: "act",
      privacyAcknowledged: "on",
      performance: schedule,
      expectedMembers: 2,
      fee: 315000,
    }),
    context,
  );
  assert.equal(unauthorisedAct.status, 403);
  const updatedAct = await artist.POST(
    post({
      action: "act",
      privacyAcknowledged: "on",
      performance: schedule,
      expectedMembers: 2,
      fee: 315000,
    }),
    {
      params: Promise.resolve({
        token: hash(bookingModel.contactBookingId(state.bookings![0])),
      }),
    },
  );
  assert.equal(updatedAct.status, 200);
  administrator = false;
  assert.equal(
    (
      await owner.GET(
        new Request("https://example.com/api/bookings?accounts=" + bookingId),
      )
    ).status,
    401,
  );
  // Even a previously valid staff credential returns no data and performs no writes.
  const day = basics.today();
  const oldAccess = { id: crypto.randomUUID(), name: "Former Shift Lead", until: "2099-12-31" };
  state.nightAccess = { [day]: oldAccess };
  const staffEndpoint = "https://example.com/api/bookings?night=" + day + "." + hash("night:" + oldAccess.id);
  const readsBeforeRetirement = workspaceReads;
  const beforeAttendance = structuredClone(state);
  const retired = await owner.GET(new Request(staffEndpoint + "&desk=1"));
  assert.equal(retired.status, 410);
  assert.deepEqual(await retired.json(), { error: "Staff links are no longer active." });
  assert.equal((await owner.POST(post({
    action: "attendance", id: bookingId, data: { result: "performed" },
  }, staffEndpoint))).status, 410);
  assert.equal(workspaceReads, readsBeforeRetirement);
  assert.deepEqual(state, beforeAttendance);
  administrator = true;
  assert.equal((await owner.POST(post({
    action: "staffLink", data: { day, name: "Former Shift Lead" },
  }))).status, 410);
  assert.equal(workspaceReads, readsBeforeRetirement);

  const first = state.bookings![0];
  const secondId = crypto.randomUUID();
  const second = { ...structuredClone(first), id: secondId, act: "Second set" };
  const cancelled = { ...structuredClone(first), id: crypto.randomUUID(), cancelled: true };
  const archived = { ...structuredClone(first), id: crypto.randomUUID(), retentionArchived: true };
  state.bookings!.push(second, cancelled, archived);
  const lineup = (b: typeof first) => ({ id: b.id, version: b.version, members: b.members.map((m) => m.id) });
  const reviewedActs = [lineup(first), lineup(second)];
  const bulk = (acts = reviewedActs, extra: Record<string, unknown> = {}) => owner.POST(post({
    action: "attendanceDate", data: { date: day, by: "Night Employee", acts, asAgreed: true, ...extra },
  }, "https://example.com/api/bookings?desk=1"));
  administrator = false;
  assert.equal((await bulk()).status, 401);
  administrator = true;
  assert.equal((await bulk(reviewedActs, { asAgreed: false })).status, 400);
  assert.equal((await bulk([reviewedActs[0]])).status, 409);
  assert.equal((await bulk([reviewedActs[0], reviewedActs[0]])).status, 409);
  assert.equal((await bulk([reviewedActs[0], { ...reviewedActs[1], version: second.version + 1 }])).status, 409);
  assert.equal((await bulk([reviewedActs[0], { ...reviewedActs[1], members: [crypto.randomUUID()] }])).status, 409);
  second.expectedMembers++;
  assert.equal((await bulk()).status, 409);
  second.expectedMembers--;
  const future = "2099-12-31";
  first.date = second.date = future;
  assert.equal((await bulk(reviewedActs, { date: future })).status, 409);
  first.date = second.date = day;
  assert.ok(state.bookings!.every((b) => !b.confirmedAt));
  const result = await bulk();
  assert.equal(result.status, 200);
  assert.equal((await result.json()).bookings.length, 4);
  assert.ok(state.bookings!.slice(0, 2).every((b) => b.confirmedBy === "Night Employee" &&
    b.members.every((m) => m.attendance === "played")));
  assert.ok(state.bookings!.slice(2).every((b) => !b.confirmedAt));
  assert.equal((await bulk()).status, 409);

  // The existing one-act Calendar action and subsequent contract/payment path still work.
  state = beforeAttendance;
  const attended = await owner.POST(post({
    action: "attendance", id: bookingId, data: {
      by: "Night Employee", note: "",
      members: state.bookings![0].members.map(({ id }) => ({ id, status: "played" })),
    },
  }));
  assert.equal(attended.status, 200);
  assert.equal(state.bookings![0].confirmedBy, "Night Employee");
  assert.equal((await approval.POST(approve("review", { timestamp: Date.now() - 121_000 }))).status, 403);
  const reviewResponse = await approval.POST(approve("review"));
  assert.equal(reviewResponse.status, 200);
  const reviewed = await reviewResponse.json();
  assert.equal(reviewed.members.length, 2);
  assert.equal(reviewed.members[0].account, undefined);
  const signingRequest = {
    review: reviewed.review,
    signer: "Venue Owner",
    accepted: true,
  };
  state.bookings![0].fee++;
  assert.equal(
    (await approval.POST(approve("sign", signingRequest))).status,
    409,
  );
  state.bookings![0].fee--;
  const reviewUrl = "https://example.com/api/booking-approval?id=" + bookingId;
  administrator = false;
  assert.equal((await approval.GET(new Request(reviewUrl))).status, 401);
  const webSign = () => approval.POST(approve("sign", signingRequest));
  assert.equal((await webSign()).status, 401);
  administrator = true;
  assert.equal((await approval.GET(new Request(reviewUrl))).status, 200);
  state.bookings![0].dueOn = "2099-02-10";
  assert.equal((await webSign()).status, 409);
  assert.equal(state.invites.length, 0);
  state.bookings![0].dueOn = basics.today();
  const approved = await webSign();
  assert.equal(approved.status, 200);
  assert.match((await approved.json()).message, /2 of 2/);
  assert.equal(state.bookings![0].confirmedBy, "Night Employee");
  const count = state.invites.length;
  assert.equal(
    (await approval.POST(approve("sign", signingRequest))).status,
    200,
  );
  assert.equal(state.invites.length, count);
  const historyCount = state.payments.length;
  const oldInvite = state.invites.find((i) => i.bookingId === bookingId)!;
  const reissued = await owner.POST(
    post({
      action: "reissue",
      id: bookingId,
      data: { memberId: oldInvite.memberId, returnBy: "2099-01-01" },
    }),
  );
  assert.equal(reissued.status, 200);
  assert.equal(state.invites.find((i) => i.id === oldInvite.id)?.revoked, true);
  const replacement = state.invites.find(
    (i) => i.memberId === oldInvite.memberId && !i.revoked,
  )!;
  assert.equal(
    replacement.offer!.organizerSignedAt,
    oldInvite.offer!.organizerSignedAt,
  );
  assert.equal(replacement.offer!.returnBy, "2099-01-01");
  for (const invite of state.invites.filter(
    (i) => i.bookingId === bookingId && !i.revoked,
  )) {
    const raw = hash("sign:" + invite.id);
    const ctx = { params: Promise.resolve({ token: raw }) };
    const form = {
      email: invite.offer!.performerEmail,
      signature: {
        name: invite.performer!.name,
        accepted: "on",
        version: invite.offer!.template.version,
      },
    };
    const wrongEmail = await signing.POST(
      post({ ...form, email: "other@example.com" }),
      ctx,
    );
    assert.equal(wrongEmail.status, 403);
    const wrongName = await signing.POST(post({ ...form, signature: { ...form.signature, name: "Someone Else" } }), ctx);
    assert.equal(wrongName.status, 400);
    assert.match((await wrongName.json()).error, new RegExp("name on the contract: " + invite.performer!.name));
    form.signature.name = "  " + invite.performer!.name.toUpperCase().replace(" ", "  ") + " ";
    const signed = await signing.POST(post(form), ctx);
    assert.equal(signed.status, 200);
    assert.equal((await signing.POST(post(form), ctx)).status, 409);
    const receiptMail = state.bookingMail!.find(
      (m) => m.id === "receipt:" + invite.id,
    )!;
    assert.equal(receiptMail.to, invite.offer!.performerEmail);
    const receiptToken = receiptMail.body.match(/register\/([a-f0-9]{64})/)![1];
    const receipt = await signing.GET(
      new Request(
        "https://example.com/register/" + receiptToken + "?receipt=1",
      ),
      {
        params: Promise.resolve({ token: receiptToken }),
      },
    );
    assert.equal(receipt.status, 200);
    assert.equal((await receipt.json()).receipt.id, invite.id);
  }
  assert.equal(state.payments.length, historyCount);
  const members = state.bookings![0].members.map((m) => ({
    bookingId,
    memberId: m.id,
  }));
  const paid = await owner.POST(
    post({
      action: "paid",
      data: {
        members,
        by: "Venue Owner",
        paidOn: basics.today(),
        reference: "Bank batch 19",
      },
    }, "https://example.com/api/bookings?desk=1"),
  );
  assert.equal(paid.status, 200);
  const paidDesk = await paid.json();
  assert.equal(paidDesk.workspace.payments.length, historyCount + 2);
  assert.ok(paidDesk.bookings[0].members.every((member: { status: string }) => member.status === "Paid"));
  assert.equal(state.payments.length, historyCount + 2);
  assert.ok(state.bookings![0].members.every((m) => m.paymentId));
  assert.equal(
    (
      await owner.POST(
        post({
          action: "paid",
          data: { members, by: "Owner", paidOn: basics.today() },
        }),
      )
    ).status,
    400,
  );

  // Exercise the current workflow again from the first invitation, with its emails.
  state = structuredClone(beforeDirectRegistration);
  outbox = [];
  state.bookings = [];
  const newBooking = () =>
    owner.POST(
      post({
        action: "createBooking",
        data: {
          requestId: bookingId,
          date: basics.today(),
          act: "Synthetic artist-first duo",
          contactName: contact.name,
          contactEmail: contact.email,
          booker: "Venue Owner",
          start: "20:00",
          end: "22:00",
          fee: 315000,
          ticketPrice: 0,
        },
      }),
    );
  const sameTimes = await owner.POST(post({ action: "createBooking", data: {
    requestId: crypto.randomUUID(), date: basics.today(), act: "Same times", contactName: contact.name,
    contactEmail: contact.email, booker: "Venue Owner", start: "20:43", end: "20:43", fee: 315000, ticketPrice: 0 } }));
  assert.equal(sameTimes.status, 400);
  assert.match((await sameTimes.json()).error, /end time must differ/);
  assert.equal(state.bookings.length, 0);
  const created = await newBooking();
  assert.equal(created.status, 200);
  assert.match((await created.json()).message, /invitation is queued/i);
  assert.equal((await newBooking()).status, 200);
  assert.equal(state.bookings.length, 1);
  assert.equal(
    state.bookingMail!.filter((mail) => mail.kind === "invitation").length,
    1,
  );
  const booking = state.bookings[0];
  assert.equal(booking.artistFirst, true);
  assert.equal(
    state.bookingMail!.find((mail) => mail.kind === "invitation")?.status,
    "pending",
  );
  assert.equal(
    bookingInvitationProgress(bookingModel.bookingOverview(state)[0].mail).action,
    "refresh",
  );
  assert.equal((await server.dispatchBookingMail()).delivery.sent, 1);
  assert.equal(
    bookingInvitationProgress(bookingModel.bookingOverview(state)[0].mail).label,
    "Sent",
  );
  const [deliveredInvitation] = outbox;
  assert.equal(deliveredInvitation.to, contact.email);
  const links = Array.from(
    deliveredInvitation.body.matchAll(/\/b\/([a-f0-9]{64})/g),
    (match: RegExpMatchArray) => match[1],
  );
  assert.deepEqual(links, [
    server.bookingToken(bookingModel.contactBookingId(booking)),
    bookingToken,
  ]);
  const contactContext = { params: Promise.resolve({ token: links[0] }) };
  const sharedContext = { params: Promise.resolve({ token: links[1] }) };

  const uncheckedContact = await artist.POST(
    post({ action: "act" }),
    contactContext,
  );
  assert.equal(uncheckedContact.status, 400);
  assert.match((await uncheckedContact.json()).error, /privacy notice/i);
  assert.equal(state.bookings![0].contactPrivacyAcknowledgement, undefined);
  const started = await artist.POST(
    post({
      action: "act",
      privacyAcknowledged: "on",
      performance: {
        start: "20:00",
        end: "22:00",
        sets: 2,
        minutesPerSet: 40,
        soundcheck: "No",
        genre: "Folk",
        getIn: "19:00",
      },
      expectedMembers: 2,
      fee: booking.fee,
      promotion: {
        bio: "A synthetic duo",
        photoUrl: "https://example.test/photo.jpg",
      },
    }),
    contactContext,
  );
  assert.equal(started.status, 200);
  assert.equal(
    (state.bookings![0] as bookingModel.Booking).contactPrivacyAcknowledgement
      ?.version,
    privacyNoticeVersion,
  );
  assert.equal(state.invites.length, 0);
  const savedPromotion = { bio: "A synthetic duo", photoUrl: "https://example.test/photo.jpg", website: "" };
  assert.deepEqual((await started.json()).promotion, savedPromotion);
  state.bookings![0].operations = { ...state.bookings![0].operations, ticketPrice: 0 };
  const contactView = await (await artist.GET(
    new Request("https://example.com/api/bookings/" + links[0]), contactContext,
  )).json();
  assert.equal(contactView.ticketPrice, 0);
  // Only the band contact and the venue can change the picture, and it leaves the agreement alone.
  process.env.STAGEBOOK_DEMO = "1";
  const image = (await sharp({ create: { width: 640, height: 480, channels: 3, background: "#805030" } }).png().toBuffer()).toString("base64");
  const versionBeforePicture = state.bookings![0].version;
  const sendPicture = (context: object, data: unknown) => artist.POST(post({ action: "picture", data }), context);
  assert.equal((await sendPicture(sharedContext, { image })).status, 403);
  assert.equal((await sendPicture(contactContext, { image: Buffer.from("not a picture").toString("base64") })).status, 400);
  const pictured = await sendPicture(contactContext, { image });
  assert.equal(pictured.status, 200);
  const bandPhoto = (state.bookings![0] as bookingModel.Booking).photo!;
  assert.match(bandPhoto, /^[a-f0-9]{32}$/);
  assert.equal((await pictured.json()).booking.picture, bandPhoto);
  assert.equal(state.bookings![0].version, versionBeforePicture);
  administrator = false;
  assert.equal((await owner.POST(post({ action: "picture", id: bookingId, data: { image: null } }))).status, 401);
  administrator = true;
  assert.equal((await owner.POST(post({ action: "picture", id: bookingId, data: { image: null } }))).status, 200);
  assert.equal((state.bookings![0] as bookingModel.Booking).photo, undefined);
  assert.equal(await bandPhotos.readBandPhoto(bandPhoto), undefined);
  delete process.env.STAGEBOOK_DEMO;
  const proofForContact = hash("synthetic-contact-proof");
  const proofForMusician = hash("synthetic-musician-proof");
  state.bookingVerifications = [
    { id: crypto.randomUUID(), bookingId, hash: hash(proofForContact), email: contact.email, expiresAt: new Date(Date.now() + 60000).toISOString() },
    { id: crypto.randomUUID(), bookingId, hash: hash(proofForMusician), email: musician.email, expiresAt: new Date(Date.now() + 60000).toISOString() },
  ];
  const getRegistration = (verification?: string) => artist.GET(
    new Request("https://example.com/api/bookings/" + links[1] + (verification ? "?verify=" + verification : "")),
    sharedContext,
  );
  for (const verification of [undefined, proofForMusician]) {
    const view = await (await getRegistration(verification)).json();
    assert.equal(view.isContact, false);
    assert.equal("promotion" in view, false);
    assert.equal("ticketPrice" in view, false);
  }
  const verifiedContact = await (await getRegistration(proofForContact)).json();
  assert.equal(verifiedContact.isContact, true);
  assert.equal(verifiedContact.ticketPrice, 0);
  assert.deepEqual(verifiedContact.promotion, savedPromotion);
  const saveSchedule = (promotion?: unknown) => artist.POST(post({
    action: "act", verification: proofForContact, privacyAcknowledged: "on",
    performance: verifiedContact.booking.performance, expectedMembers: 2, fee: booking.fee, promotion,
  }), sharedContext);
  const scheduleOnly = await saveSchedule();
  assert.equal(scheduleOnly.status, 200);
  assert.deepEqual((await scheduleOnly.json()).promotion, savedPromotion);
  const clearPromotion = await saveSchedule({ bio: "", photoUrl: "", website: "" });
  assert.equal(clearPromotion.status, 200);
  assert.deepEqual((await clearPromotion.json()).promotion, { bio: "", photoUrl: "", website: "" });
  assert.equal((await saveSchedule(savedPromotion)).status, 200);
  assert.equal(booking.companyFirst, true);
  const existingArtistFirstState = structuredClone(state);
  for (const person of [contact, musician]) {
    const registered = await artist.POST(post({
      action: "register", privacyAcknowledged: "on", verification: person === contact ? proofForContact : proofForMusician,
      profile: { ...person, preferredPaymentType: "Bank transfer" },
    }), sharedContext);
    assert.equal(registered.status, 200);
  }
  assert.equal(state.invites.length, 0);
  assert.equal(state.bookingMail!.filter((mail) => mail.kind === "contract").length, 0);
  const unsignedCompanyBooking = structuredClone(state);
  assert.equal((await recordAttendance()).status, 200);
  assert.equal(state.bookingMail!.filter((mail) => mail.kind === "contract").length, 0);
  await assertNotPayable();
  state = unsignedCompanyBooking;
  const companyReview = await (await approval.POST(approve("review"))).json();
  assert.equal(companyReview.companyFirst, true);
  assert.equal(companyReview.countersign, false);
  assert.equal((await approval.POST(approve("sign", {
    review: companyReview.review, signer: "Venue Owner", accepted: true,
  }))).status, 200);
  assert.equal(state.invites.length, 2);
  assert.ok(state.invites.every((i) => i.offer?.organizerSignedAt));
  const signedByVenue = await (await getRegistration()).json();
  assert.equal(signedByVenue.booking.approved, true);
  assert.equal(signedByVenue.booking.venueSigned, true);
  assert.equal(signedByVenue.booking.attendanceRecorded, false);
  assert.deepEqual(signedByVenue.booking.progress, { required: 2, signed: 0, paid: 0, paymentReview: false });
  assert.equal(state.bookingMail!.filter((mail) => mail.kind === "contract").length, 0);
  assert.equal((await server.dispatchBookingMail()).delivery.sent, 0);
  const held = state.invites.map((i) => ({ params: Promise.resolve({ token: hash("sign:" + i.id) }) }));
  // Signed by the venue, but nothing reaches the musicians until the venue presses "Send contracts".
  assert.equal((await signing.GET(new Request("https://example.com/register/held"), held[0])).status, 409);
  assert.equal(bookingModel.bookingOverview(state)[0].workflow.action, "send");
  assert.equal((await owner.POST(post({ action: "sendContracts", id: bookingId }))).status, 200);
  assert.equal((await owner.POST(post({ action: "sendContracts", id: bookingId }))).status, 400);
  assert.equal(state.bookingMail!.filter((mail) => mail.kind === "contract").length, 2);
  assert.equal((await signing.GET(new Request("https://example.com/register/held"), held[1])).status, 200);
  const [presentMember, absentMember] = state.bookings![0].members;
  const confirmCompanyShow = () => owner.POST(post({
    action: "attendance", id: bookingId,
    data: { by: "Night Employee", note: "One musician did not play",
      members: [{ id: presentMember.id, status: "played" }, { id: absentMember.id, status: "absent" }] },
  }));
  // Attendance opens when the show starts, and a saved copy of the workspace is renewed at that minute.
  setClock("2026-12-07T18:59:00Z");
  const early = await confirmCompanyShow();
  assert.equal(early.status, 400);
  assert.match((await early.json()).error, /opens when the show starts, at 20:00/);
  state.auth = { email: "private-admin@example.test", passwordHash: "internal-auth-secret" };
  const beforeShow = (await desk()).headers.get("etag")!;
  assert.equal((await desk(beforeShow)).status, 304);
  assert.equal(state.bookings![0].confirmedAt, undefined);
  setClock("2026-12-07T19:00:00Z");
  assert.equal((await desk(beforeShow)).status, 200);
  delete state.auth;
  assert.equal((await confirmCompanyShow()).status, 200);
  assert.equal((await confirmCompanyShow()).status, 200);
  setClock(lateEvening);
  const companyRequests = state.bookingMail!.filter((mail) => mail.kind === "contract");
  assert.equal(companyRequests.length, 2);
  assert.equal(bookingModel.bookingOverview(state)[0].members[0].status, "Awaiting signature");
  await assertNotPayable();
  assert.equal((await server.dispatchBookingMail()).delivery.sent, 0);
  // Once attendance is recorded, a musician who did not play can no longer sign.
  assert.equal((await signing.GET(new Request("https://example.com/register/held"), held[1])).status, 409);
  state.bookings![0].date = relativeDay(-1);
  for (const ctx of [contactContext, sharedContext]) {
    const progress = await artist.GET(new Request(artistUrl + "?verify=" + proofForMusician), ctx);
    assert.equal(progress.status, 200);
    const view = await progress.json();
    assert.equal(view.booking.registrationExpired, true);
    assert.equal(view.booking.attendanceRecorded, true);
    assert.deepEqual(view.booking.progress, { required: 1, signed: 0, paid: 0, paymentReview: true });
    for (const field of ["profile", "email", "masked"])
      assert.equal(field in view, false);
    if (ctx === sharedContext) assert.equal("members" in view, false);
    for (const action of ["verify", "register", "act"])
      assert.equal((await artist.POST(post({ action }), ctx)).status, 410);
  }
  assert.equal((await signing.GET(new Request("https://example.com/register/held"), held[0])).status, 200);
  state.bookings![0].date = prior;
  assert.equal((await signing.POST(post({
    email: contact.email, signature: { name: contact.name, accepted: "on", version: conditions.venueTemplate.version },
  }), held[0])).status, 200);
  assert.deepEqual(bookingModel.bookingOverview(state)[0].members.map(m => m.status), ["Ready to pay", "Artist absent"]);
  assert.equal(state.payments.length, historyCount);
  assert.deepEqual((await (await getRegistration()).json()).booking.progress,
    { required: 1, signed: 1, paid: 0, paymentReview: true });
  // A missing bank account is added from its own link, after registration closed and without touching the contract.
  administrator = false;
  assert.equal((await owner.POST(post({ action: "requestBank", id: bookingId, data: { memberId: presentMember.id } }))).status, 401);
  administrator = true;
  assert.equal((await owner.POST(post({ action: "requestBank", id: bookingId, data: { memberId: presentMember.id } }))).status, 200);
  const bankSecret = state.bookingMail!.findLast((mail) => mail.kind === "bank")!.body.match(/bank=([a-f0-9]{64})/)![1];
  const bankPage = (secret: string) => artist.GET(new Request(artistUrl + "?bank=" + secret), sharedContext);
  const opened = await bankPage(bankSecret);
  assert.equal(opened.status, 200);
  assert.deepEqual(Object.keys(await opened.json()).sort(), ["act", "date", "name", "picture", "venue"]);
  assert.equal((await bankPage("f".repeat(64))).status, 410);
  const signedBefore = structuredClone([state.contracts, state.bookings![0].version]);
  const bankDetails = { registration: "4321", account: "0000004321" };
  // The link opens nothing else, and another link does not open this.
  assert.equal((await artist.POST(post({ action: "bank", request: proofForMusician, details: bankDetails }), sharedContext)).status, 410);
  assert.equal((await artist.POST(post({ action: "bank", request: bankSecret, details: bankDetails }), sharedContext)).status, 200);
  assert.equal((await artist.POST(post({ action: "bank", request: bankSecret, details: bankDetails }), sharedContext)).status, 410);
  assert.equal(state.bookings![0].members.find(({ id }) => id === presentMember.id)!.payout!.account, "0000004321");
  assert.deepEqual([state.contracts, state.bookings![0].version], signedBefore);
  assert.equal((await owner.POST(post({
    action: "paid",
    data: { members: [{ bookingId, memberId: presentMember.id }], by: "Venue Owner", paidOn: day },
  }))).status, 200);
  assert.deepEqual((await (await getRegistration()).json()).booking.progress,
    { required: 1, signed: 1, paid: 1, paymentReview: true });
  assert.equal((await owner.POST(post({
    action: "resolveException", id: bookingId,
    data: { memberId: absentMember.id, by: "Venue Owner", reason: "Musician did not perform", accepted: true },
  }))).status, 200);
  assert.deepEqual((await (await getRegistration()).json()).booking.progress,
    { required: 1, signed: 1, paid: 1, paymentReview: false });

  // The unmarked, pre-change booking must still use musician-first signing.
  state = existingArtistFirstState;
  delete state.bookings![0].companyFirst;
  outbox.splice(1);
  for (const [index, person] of [contact, musician].entries()) {
    const registered = await artist.POST(
      post({
        action: "register",
        privacyAcknowledged: "on",
        verification: person === contact ? proofForContact : proofForMusician,
        profile: { ...person, preferredPaymentType: "Bank transfer" },
      }),
      sharedContext,
    );
    assert.equal(registered.status, 200);
    assert.equal(state.invites.length, index === 0 ? 0 : 2);
    assert.equal(
      state.bookings![0].members[index].privacyAcknowledgement?.version,
      privacyNoticeVersion,
    );
    assert.ok(
      state.bookings![0].members[index].privacyAcknowledgement?.acknowledgedAt,
    );
  }
  assert.equal((await approval.POST(approve("review"))).status, 409);
  const unsignedWorkspace = await (await owner.GET(new Request("https://example.com/api/bookings"))).json();
  assert.equal(unsignedWorkspace.bookings[0].workflow.action, "confirm");
  assert.equal(unsignedWorkspace.bookings[0].workflow.reason, "Musician signatures pending (0/2)");
  assert.match(overview().workflow.label, /Ready to confirm/);
  const beforeUnsignedAttendance = structuredClone(state);
  assert.equal((await recordAttendance()).status, 200);
  await assertNotPayable();
  assert.match(overview().workflow.label, /Waiting for signatures/);
  state = beforeUnsignedAttendance;
  const receiptTokens = new Map<string, string>();
  const pdfRoute = route("../app/api/register/[token]/pdf/route.ts");
  const getPdf = (token: string, receipt = ""): Promise<Response> =>
    pdfRoute.GET(new Request("https://example.test/api/register/" + token + "/pdf" + receipt), { params: Promise.resolve({ token }) });
  for (const invite of state.invites) {
    assert.equal(invite.offer!.organizerSignedAt, undefined);
    assert.equal(invite.offer!.genre, "Folk");
    assert.equal(invite.offer!.getIn, undefined);
    assert.equal(invite.offer!.soundcheckRequired, undefined);
    const email = invite.offer!.performerEmail;
    const message = outbox.find((mail) => mail.to === email && mail.body.includes(hash("sign:" + invite.id)));
    assert.ok(message);
    assert.equal(
      state.bookingMail!.find((mail) => mail.id === "contract:" + invite.id)
        ?.status,
      "sent",
    );
    const token: string = message.body.match(/register\/([a-f0-9]{64})/)![1];
    const unsigned: Response = await getPdf(token);
    assert.equal(unsigned.status, 200);
    assert.equal(unsigned.headers.get("Content-Type"), "application/pdf");
    assert.equal(Buffer.from(await unsigned.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
    const signed: Response = await signing.POST(
      post({
        email,
        signature: {
          name: invite.performer!.name,
          accepted: "on",
          version: invite.offer!.template.version,
        },
      }),
      { params: Promise.resolve({ token }) },
    );
    assert.equal(signed.status, 200);
    receiptTokens.set(email, receiptTokenFor(invite.id));
  }
  assert.equal(
    state.bookingMail!.some((mail) => mail.kind === "receipt"),
    false,
  );
  const getReceipt = (token: string) =>
    signing.GET(
      new Request("https://example.test/register/" + token + "?receipt=1"),
      { params: Promise.resolve({ token }) },
    );
  assert.equal(
    (await getReceipt(receiptTokens.get(contact.email)!)).status,
    404,
  );
  await assertNotPayable();
  const beforeChecklist = structuredClone(state);
  assert.equal((await recordAttendance()).status, 200);
  assert.ok(
    state.bookings![0].members.every(
      (member) => member.attendance === "played",
    ),
  );
  state = beforeChecklist;
  const [played, absent] = state.bookings![0].members;
  const checklist = await owner.POST(
    post({
      action: "attendance",
      id: bookingId,
      data: {
        by: "Venue Owner",
        note: "One musician did not perform.",
        members: [
          { id: played.id, status: "played" },
          { id: absent.id, status: "absent" },
        ],
      },
    }),
  );
  assert.equal(checklist.status, 200);
  assert.equal(state.bookings![0].members[1].attendance, "absent");
  await assertNotPayable();
  const review = await (await approval.POST(approve("review"))).json();
  assert.equal(review.countersign, true);
  assert.deepEqual(
    review.members.map((member: { id: string }) => member.id),
    [played.id],
  );
  assert.equal(
    (
      await approval.POST(
        approve("sign", {
          review: review.review,
          signer: "Venue Owner",
          accepted: true,
        }),
      )
    ).status,
    200,
  );
  const contracts = state.contracts!.filter(
    (contract) => contract.bookingId === bookingId,
  );
  assert.equal(contracts.length, 2);
  const contractRequest = () => workspace.GET(new Request(
    "https://example.com/api/workspace?contract=" + contracts[0].id,
  ));
  const readsBeforeContract = workspaceReads;
  const auditsBeforeContract = auditViews;
  assert.equal((await contractRequest()).status, 200);
  assert.equal(workspaceReads, readsBeforeContract);
  assert.equal(auditViews, auditsBeforeContract + 1);
  contractAuditFailure = true;
  assert.equal((await contractRequest()).status, 503);
  assert.equal(workspaceReads, readsBeforeContract);
  assert.equal(auditViews, auditsBeforeContract + 1);
  contractAuditFailure = false;
  assert.equal(
    contracts.find(
      (contract) => contract.offer.performerEmail === contact.email,
    )?.offer.organizerSigner,
    "Venue Owner",
  );
  assert.equal(
    contracts.find(
      (contract) => contract.offer.performerEmail === musician.email,
    )?.offer.organizerSignedAt,
    undefined,
  );
  const receiptMail = outbox.filter((mail) =>
    mail.body.includes("?receipt=1"),
  );
  assert.equal(receiptMail.length, 1);
  assert.equal(receiptMail[0].to, contact.email);
  const deliveredReceiptToken = receiptMail[0].body.match(
    /register\/([a-f0-9]{64})/,
  )![1];
  assert.equal(deliveredReceiptToken, receiptTokens.get(contact.email));
  assert.equal((await getReceipt(deliveredReceiptToken)).status, 200);
  assert.equal((await getPdf(deliveredReceiptToken, "?receipt=1")).status, 200);
  assert.equal((await getPdf(receiptTokens.get(musician.email)!, "?receipt=1")).status, 404);
  const venuePdf = route("../app/api/contracts/[id]/pdf/route.ts");
  const openVenuePdf = (): Promise<Response> =>
    venuePdf.GET(new Request("https://example.test/"), { params: Promise.resolve({ id: state.contracts!.at(-1)!.id }) });
  assert.equal((await openVenuePdf()).status, 200);
  administrator = false;
  assert.equal((await openVenuePdf()).status, 401);
  administrator = true;
  assert.equal(
    (await getReceipt(receiptTokens.get(musician.email)!)).status,
    404,
  );

  assert.equal(overview().workflow.label, "Ready to pay");
  assert.equal(overview().workflow.action, "pay");
  assert.deepEqual(overview().members.map((member) => member.status), ["Ready to pay", "Artist absent"]);
  assert.equal((await pay([absent.id])).status, 400);
  assert.equal((await pay([played.id])).status, 200);
  assert.equal((await pay([played.id])).status, 400);
  assert.equal(state.payments.length, historyCount + 1);
  assert.ok(state.bookings![0].members[0].paymentId);
  assert.equal(state.bookings![0].members[1].paymentId, undefined);
  assert.match(overview().workflow.label, /^Needs attention/);
  const resolved = await owner.POST(
    post({
      action: "resolveException",
      id: bookingId,
      data: {
        memberId: absent.id,
        by: "Venue Owner",
        reason: "No fee due in this synthetic case",
        accepted: true,
      },
    }),
  );
  assert.equal(resolved.status, 200);
  assert.equal(overview().workflow.label, "Complete");
  assert.equal(overview().workflow.action, "none");
  assert.equal(state.payments.length, historyCount + 1);
  const old = state.bookings![0];
  old.date = "2020-01-01";
  assert.equal((await getRegistration()).status, 200);
  old.retentionArchived = true;
  assert.equal((await getRegistration()).status, 404);
});
