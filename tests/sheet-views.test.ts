import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const code = readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8");
const id = "32b0326d-27bd-4fea-8a67-de85f396c57f";
const id2 = "c15849e1-43c9-4543-9f4d-6d53d64b4066";
const id3 = "b614ec19-02b5-48ed-9abe-9b144bcc2ccc";

const valid = {
  requestId: id, date: "2026-03-01", act: "Test Quartet", contactName: "Test Band Contact",
  contactEmail: "CONTACT@EXAMPLE.TEST", booker: "Test Booker", ticketPrice: "0", fee: "2050,50",
};

test("the sidebar validates seven booking inputs, normalizes DKK and rejects formulas", () => {
  const { stagebookSidebarInput, stagebookNewBookingHtml } = runInNewContext(
    code + "\n({stagebookSidebarInput,stagebookNewBookingHtml});",
  );
  const input = stagebookSidebarInput(valid);
  assert.equal(input.ticketPrice, 0);
  assert.equal(input.fee, 205050);
  assert.equal(input.contactEmail, "contact@example.test");
  assert.equal(input.requestId, id);
  for (const override of [
    { date: "2026-02-31" }, { act: "=IMPORTXML(\"example.test\",1)" },
    { contactEmail: "broken" }, { booker: " " }, { contactName: "" },
    { requestId: "123" }, { ticketPrice: "-1" }, { fee: "0" }, { fee: "1.999" },
  ]) assert.throws(() => stagebookSidebarInput({ ...valid, ...override }));
  const html = stagebookNewBookingHtml(id);
  assert.match(html, /saveStagebookSidebarBooking\(fields\)/);
  assert.ok(html.includes(id));
  assert.equal([...html.matchAll(/<input\b[^>]+required>/g)].length, 7);
});

test("repeating the sidebar request reuses the original row and synchronizes under lock", () => {
  const rows: unknown[][] = [];
  let locks = 0, releases = 0, flushes = 0, syncs = 0;
  let stored = { auth: true, bookings: [], bookingMail: [] } as {
    auth: boolean; bookings: { id: string }[]; bookingMail: { bookingId: string; kind: string; status: string }[];
  };
  const sheet = {
    getLastRow: () => rows.length + 1,
    getMaxRows: () => 10,
    getRange: (row: number, column: number) => ({
      getValues: () => rows.map(item=>[item[column-1]]),
      setValues: (values: unknown[][]) => { rows[row-2] = values[0]; },
      setNumberFormat: () => {},
    }),
  };
  const hooks = {
    read: () => stored,
    check: () => sheet,
    sync: () => {
      syncs++;
      const bookingId = String(rows[0][22]);
      if (!stored.bookings.length) stored.bookings.push({ id: bookingId });
      if (!stored.bookingMail.length) stored.bookingMail.push({ bookingId, kind: "invitation", status: "pending" });
    },
  };
  const save = runInNewContext(code + "\nreadStoredState=hooks.read;requireStagebookBookingSheet=hooks.check;syncAndQueueBookingMail=hooks.sync;currentBookingMail=()=>true; saveStagebookSidebarBooking;",
    { hooks, SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSpreadsheetTimeZone: () => "Europe/Copenhagen" }), flush: () => { flushes++; } },
      PropertiesService: { getScriptProperties: () => ({}) }, LockService: { getScriptLock: () => ({
        tryLock: () => { locks++; return true; }, releaseLock: () => { releases++; },
      }) } });
  assert.match(save(valid).message, /invitation is queued/);
  assert.match(save(valid).message, /invitation is queued/);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][22], id);
  assert.equal(rows[0][3], 0);
  assert.equal(rows[0][18], 2050.5);
  assert.deepEqual([locks, releases, flushes, syncs, stored.bookingMail.length], [2, 2, 2, 2, 1]);
});

test("payment output installation avoids occupied or grouped columns and is idempotent", () => {
  const install = runInNewContext(code + "\ninstallStagebookPaymentResultColumn;");
  for (const example of [
    { last: 52, width: 52, grouped: false, output: 53 },
    { last: 53, width: 56, grouped: false, output: 54 },
    { last: 52, width: 55, grouped: true, output: 56 },
  ]) {
    const headers = new Map<number, string>([[52, "Actual payment date"]]);
    if (example.last === 53) headers.set(53, "Existing staff field");
    let width = example.width;
    const insertions: number[] = [];
    const storage = new Map<string, string>();
    const props = { getProperty: (key: string) => storage.get(key), setProperty: (key: string, value: string) => storage.set(key, value) };
    const sheet = {
      getMaxColumns: () => width, getMaxRows: () => 10, getLastColumn: () => example.last,
      getColumnGroupDepth: () => example.grouped ? 1 : 0,
      insertColumnsAfter: (_column: number, count: number) => { width += count; insertions.push(count); },
      getRange: (_row: number, column: number) => ({
        getValue: () => headers.get(column) || "",
        isBlank: () => !headers.has(column), getNotes: () => [[""]],
        setValue(value: string) { headers.set(column, value); return this; },
        setBackground() { return this; }, setFontColor() { return this; },
        setFontWeight() { return this; }, setNote() {},
      }),
    };
    install(sheet, props);
    install(sheet, props);
    assert.equal(headers.get(example.output), "Payment entry result");
    assert.equal(headers.get(52), "Actual payment date");
    if (example.last === 53) assert.equal(headers.get(53), "Existing staff field");
    assert.ok(insertions.length <= 1);
  }
});

test("dashboard links follow workflow and use recorded non-void payment dates", () => {
  const records = runInNewContext(code + "\nbookingStage=(_,booking)=>booking.stage; stagebookDashboardRows;");
  const state = {
    bookings: [
      { id, date: "2026-03-03", act: "Upcoming", operations: { booker: "Test Booker" },
        members: [{ paymentId: "linked" }], stage: { label: "Needs attention", action: "details" } },
      { id: id2, date: "2026-02-25", act: "Payment queue", members: [],
        stage: { label: "Ready to pay", action: "pay" } },
      { id: id3, date: "2026-03-02", act: "Cancelled", cancelled: true, members: [], stage: { action: "none" } },
    ],
    payments: [
      { bookingId: id, kind: "Payment", paidOn: "2026-02-24" },
      { id: "linked", kind: "Payment", paidOn: "2026-02-27" },
      { bookingId: id, kind: "Payment", paidOn: "2026-02-28", voidReason: "Voided" },
      { bookingId: id, kind: "Refund", paidOn: "2026-02-28" },
    ],
  };
  const [attention, upcoming, pay] = records(state, "2026-03-01");
  assert.equal(attention.items.length, 1);
  assert.equal(upcoming.items.length, 1);
  assert.equal(attention.items[0].lastPayment, "2026-02-27");
  assert.equal(attention.items[0].action.label, "Review issue");
  assert.equal(attention.items[0].action.url, "https://dmf-eta.vercel.app/?booking=" + id);
  assert.equal(pay.items[0].action.label, "Record payment");
  assert.equal(pay.items[0].action.url, "https://dmf-eta.vercel.app/?bookingPayments=" + id2);
});

test("payment entry reports success, rejection, and uncertain submission without exposing raw errors", () => {
  for (const scenario of ["success","future","uncertain"]) {
    const visible: string[] = [];
    const requests: string[] = [];
    let value: string | number = scenario === "future" ? "01.01.9999" : "25.11.2025";
    const cell = {
      getSheet: ()=>sheet, getRow: ()=>2, getValue: ()=>value, getFormula: ()=>"",
      setValue: (next: number)=>{value=next;}, setNumberFormat: ()=>{}, setNote: ()=>{},
    };
    const sheet = { getMaxColumns: ()=>53, getRange: (row: number, column: number)=>({
      getValue: ()=>row===1 && column===53 ? "Payment entry result" : id,
      setValue(text: string) { visible.push(text); return this; },
      setBackground() { return this; }, setFontColor() {},
    }) };
    const book = { getId: ()=>"workbook", getSpreadsheetTimeZone: ()=>"Europe/Copenhagen",
      getOwner: ()=>({getEmail: ()=>"owner@example.test"}), toast: ()=>{} };
    const hooks = {
      state: ()=>({bookings:[{id,expectedMembers:1,members:[{id:id2}]}],payments:[]}),
      approve: (input: {action: string})=>{
        requests.push(input.action);
        if (input.action==="paymentsReview") return { date:"2025-11-24", review:"test", ready:[{id:id2}] };
        if (scenario==="uncertain") throw Error("Raw-service-detail-should-not-be-on-dashboard");
        return {message:"Recorded."};
      },
    };
    const record = runInNewContext(code + "\nmodernBookingSheet=()=>true;readStoredState=hooks.state;requestSheetApproval=hooks.approve;sheetValue=()=>({numberValue:45986});recordBookingPaymentDate;",
      { hooks, PropertiesService: { getScriptProperties: ()=>({getProperty:(key: string)=>key==="SPREADSHEET_ID" ? "workbook" : "53"}) },
        Utilities:{formatDate:(d: Date)=>d.toISOString().slice(0,10)} });
    record({source:book,range:cell,user:{getEmail:()=>"owner@example.test"}});
    if (scenario==="success") assert.deepEqual(visible, ["Recorded · 1 payment(s)"]);
    if (scenario==="uncertain") assert.deepEqual(visible, ["Not confirmed · Check Payments before retrying."]);
    if (scenario==="future") {
      assert.deepEqual(requests, []);
      assert.deepEqual(visible, ["Not recorded · Date is in the future."]);
    }
  }
});

test("owner installer refuses an unrelated tab without replacing it or running automation", () => {
  const values = new Map<string,string>([["SPREADSHEET_ID","workbook"]]);
  let writes = 0, releases = 0;
  let currentUser = "owner@example.test";
  const props = {getProperty: (key:string)=>values.get(key),setProperty:()=>{writes++;}};
  const book = { getOwner:()=>({getEmail:()=>"owner@example.test"}),
    getSheetByName:()=>({getSheetId:()=>13}), insertSheet:()=>{writes++} };
  const hooks = { sheet: { getMaxColumns:()=>52, getRange:()=>({getValue:()=>"Actual payment date"}) } };
  const install = runInNewContext(code + "\nrequireStagebookBookingSheet=()=>hooks.sheet; installStagebookSheetViews;",
    { hooks, SpreadsheetApp:{getActiveSpreadsheet:()=>book}, Session:{getActiveUser:()=>({getEmail:()=>currentUser})},
      PropertiesService:{getScriptProperties:()=>props}, LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{releases++}})} });
  assert.throws(install, /will not overwrite/);
  assert.equal(writes, 0);
  assert.equal(releases, 1);
  currentUser = "worker@example.test";
  assert.throws(install, /Only the workbook owner/);
  assert.equal(writes, 0);
});

test("projection writes rich text and excludes source-only contact and payout fields", () => {
  const output: Record<string,unknown> = {};
  const range = {
    setRichTextValues(values: unknown) {output.values=values;return this;},
    setBackgrounds() {return this;},setFontColors() {return this;},
    setFontWeights() {return this;},setWrap() {},
  };
  const dashboard = {getLastRow:()=>0,getMaxRows:()=>50,getSheetId:()=>13,getRange:()=>range};
  const book = {getSheetByName:()=>dashboard,getSpreadsheetTimeZone:()=>"Europe/Copenhagen"};
  const props = {getProperty:(key: string) => key === "STAGEBOOK_DASHBOARD_SHEET_ID" ? "13" : null};
  const spreadsheet = {newRichTextValue:()=>{
    const item = {text:"",url:""};
    return {setText(text: string){item.text=text;return this;},setLinkUrl(url:string){item.url=url;return this;},build:()=>item};
  }};
  const project = runInNewContext(code + "\nbookingStage=()=>({label:'Ready to pay',action:'pay'});refreshStagebookDashboard;",
    {SpreadsheetApp:spreadsheet,Utilities:{formatDate:()=>"2026-03-01"}});
  project(book,{bookings:[{id,act:"=Stage Name",date:"2026-02-25", contactEmail:"private-contact@example.test",
    operations:{booker:"Test Booker"},members:[{payoutReference:"PRIVATE_PAYOUT"}]}],
    payments:[{bookingId:id,kind:"Payment",paidOn:"2026-02-26"}]},props);
  const rendered = JSON.stringify(output.values);
  assert.match(rendered, /"text":"=Stage Name"/);
  assert.match(rendered, /Test Booker/);
  assert.match(rendered, /26\.02\.2026/);
  assert.match(rendered, /bookingPayments=/);
  assert.doesNotMatch(rendered,/private-contact|PRIVATE_PAYOUT/);
});

test("the overnight projection refresh changes only next-action columns without a booking edit", () => {
  const values = new Map<string, unknown>();
  let day = "2026-03-01";
  let calls = 0;
  let storedDay = "";
  const headings: Record<string,string> = {A1:"Dato",AD1:"Contact name",AR1:"Workflow status",AS1:"Next action"};
  const sheet = {
    getMaxColumns: () => 53,
    getLastRow: () => 3,
    getRange: (r: string | number, c?: number) => ({
      getValue: () => headings[String(r)] || "",
      getValues: () => [[id], [""]],
      setValue: (v: string) => { calls++; values.set(r + ":" + c, v); },
      setRichTextValue: (v: object) => { calls++; values.set(r + ":" + c, v); },
      clearContent: () => { calls++; values.delete(r + ":" + c); },
    }),
  };
  const shared = {today: () => day};
  const refresh = runInNewContext(code + "\ntoday=shared.today;refreshStagebookDailyBookingActions;", {
    shared,
    SpreadsheetApp: {newRichTextValue: () => {
      const entry = { text:"", url:"" };
      return { setText(t: string) { entry.text=t; return this; }, setLinkUrl(l: string) { entry.url=l; return this; }, build: () => entry };
    }},
  });
  const state = { bookings:[{
    id, date:"2026-03-02", act:"Synthetic act", artistFirst:true, fee:10000, performance:{},
    expectedMembers:1, members:[{id:id2}], version:1, contractsVersion:1,
  }], payments:[], invites:[], contracts:[], bookingMail:[] };
  const book = {getSheetByName: () => sheet};
  const props = {getProperty:(key: string) => key === "STAGEBOOK_ACTIONS_DAY_ATTENDANCE_V1" ? storedDay : null, setProperty: (_: string, value: string) => { storedDay=value; }};
  refresh(book,state,props);
  assert.equal(values.get("2:44"), "Waiting for signatures");
  assert.equal(values.has("2:45"), false);
  refresh(book,state,props);
  assert.equal(calls, 2);
  day = "2026-03-02";
  refresh(book,state,props);
  assert.match(String(values.get("2:44")), /Ready to confirm.*Musician signatures pending/);
  assert.deepEqual(values.get("2:45"), { text:"Confirm performance", url:"https://dmf-eta.vercel.app/?booking="+id+"#confirm-performance" });
  assert.equal(calls, 4);
  assert.deepEqual([...values.keys()], ["2:44", "2:45"]);
});

test("staging action links target the configured origin and mail requires a test recipient", () => {
  const { stagebookOrigin, stagebookBookingAction, stagebookMailPermitted } = runInNewContext(
    code + "\n({stagebookOrigin,stagebookBookingAction,stagebookMailPermitted});",
  );
  const settings = new Map([["STAGEBOOK_APP_ORIGIN", "https://stagebook.example.test"]]);
  const props = { getProperty: (name: string) => settings.get(name) };
  assert.equal(stagebookBookingAction({ id }, { action: "confirm" }, props).url,
    "https://stagebook.example.test/?booking=" + id + "#confirm-performance");
  assert.equal(stagebookMailPermitted(props, "tester@example.test"), false);
  settings.set("STAGEBOOK_TEST_RECIPIENTS", "Tester@example.test, qa@example.test");
  assert.equal(stagebookMailPermitted(props, "tester@example.test", "https://stagebook.example.test"), true);
  assert.equal(stagebookMailPermitted(props, "tester@example.test", "https://dmf-eta.vercel.app"), false);
  assert.equal(stagebookMailPermitted(props, "other@example.test"), false);
  settings.set("STAGEBOOK_APP_ORIGIN", "https://stagebook.example.test/other-path");
  assert.throws(() => stagebookOrigin(props), /HTTPS origin/);
});
