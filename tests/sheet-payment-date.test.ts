import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const code = readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8");
const id = "32b0326d-27bd-4fea-8a67-de85f396c57f";

function fixture({ editor = "owner@example.test", date = "25.11.2025",
  ready = ["musician-1", "musician-2"] as readonly string[], formula = "", columns = 1, rows = 1,
  editDuringReview = false } = {}) {
  let value: string | number = date;
  let note = "", format = "", automation = 0;
  let recordCalls: Record<string, unknown>[] = [];
  const sheet = {
    getName: () => "Bookings",
    getRange: (row: number, column: number) => ({
      getValue: () => row === 1 && column === 52 ? "Actual payment date" : id,
    }),
  };
  const cell = {
    getSheet: () => sheet, getRow: () => 2, getColumn: () => 52,
    getNumColumns: () => columns, getNumRows: () => rows,
    getValue: () => value, getFormula: () => formula,
    setValue: (next: number) => { value = next; },
    setNumberFormat: (next: string) => { format = next; },
    setNote: (next: string) => { note = next; },
  };
  const book = {
    getId: () => "test-workbook", getSpreadsheetTimeZone: () => "Europe/Copenhagen",
    getOwner: () => ({ getEmail: () => "owner@example.test" }), toast: () => {},
  };
  const hooks = {
    run: () => { automation++; },
    stored: () => ({
      bookings: [{ id, expectedMembers: 2, members: [
        { id: "musician-1", paymentId: "payment-1" }, { id: "musician-2", paymentId: "payment-2" },
      ] }],
      payments: [],
    }),
    approval: (request: Record<string, unknown>) => {
      if (request.action === "paymentsReview") {
        if (editDuringReview) value = "26.11.2025";
        return { date: "2025-11-23", review: "test-review",
          ready: ready.map(member => ({ id: member })) };
      }
      recordCalls.push(request);
      return { message: "Recorded." };
    },
  };
  const edit = runInNewContext(code + "\n" +
    "modernBookingSheet = () => true; readStoredState = hooks.stored;\n" +
    "runBookingAutomation = hooks.run; requestSheetApproval = hooks.approval;\n" +
    "sheetValue = () => ({numberValue: 45986}); bookingSheetEdited;",
    { hooks, PropertiesService: { getScriptProperties: () => ({ getProperty: () => "test-workbook" }) },
      Utilities: { formatDate: (d: Date) => d.toISOString().slice(0, 10) } });
  edit({ source: book, range: cell, value: date, user: { getEmail: () => editor } });
  return { value, note, format, automation, recordCalls };
}

test("single AZ edit records all ready payments with an ISO date and formats the cell", () => {
  const result = fixture();
  assert.equal(result.automation, 0);
  assert.equal(result.recordCalls.length, 1);
  assert.equal(result.recordCalls[0].paidOn, "2025-11-25");
  assert.equal(result.recordCalls[0].selection, "all");
  assert.equal(result.recordCalls[0].review, "test-review");
  assert.equal(result.format, "dd.mm.yyyy");
  assert.equal(result.note, "Recorded.");
});

test("AZ rejects ineligible entries without recording a payment", () => {
  for (const [options, error] of [
    [{ editor: "employee@example.test" }, /workbook owner/],
    [{ date: "31.11.2025" }, /dd\.mm\.yyyy/],
    [{ date: "01.01.9999" }, /future/],
    [{ date: "22.11.2025" }, /before the performance/],
    [{ ready: ["musician-1"] }, /Every remaining musician/],
    [{ formula: "=TODAY()" }, /dd\.mm\.yyyy/],
  ] as const) {
    const result = fixture(options);
    assert.equal(result.recordCalls.length, 0);
    assert.match(result.note, error);
  }
});

test("multi-row and stale AZ edits cannot record payments", () => {
  assert.equal(fixture({ rows: 2 }).recordCalls.length, 0);
  const stale = fixture({ editDuringReview: true });
  assert.equal(stale.recordCalls.length, 0);
  assert.equal(stale.value, "26.11.2025");
});
