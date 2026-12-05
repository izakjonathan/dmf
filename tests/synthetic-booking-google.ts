import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import type { Workspace } from "../lib/model.ts";

const script = readFileSync(
  new URL("../public/Code.gs", import.meta.url),
  "utf8",
);
const pdf = readFileSync(
  new URL("../public/legal/DMF_Standardkontrakt.pdf", import.meta.url),
);

type BookingInput = {
  requestId: string;
  date: string;
  act: string;
  contactName: string;
  contactEmail: string;
  booker: string;
  fee: number;
  ticketPrice: number;
};

export function syntheticBookingGoogle(secret: string, origin: string) {
  const emails: Array<{
    to: string;
    subject: string;
    body: string;
    attachments?: (typeof blob)[];
  }> = [];
  let lastRow = 1;
  const row: unknown[] = Array(52).fill("");
  const header: string[] = Array(52).fill("");
  const seedHeaders = (operations: string[], workflow: string[]) => {
    header.splice(0, operations.length, ...operations);
    header.splice(29, workflow.length, ...workflow);
    header[43] = "Workflow status";
    header[45] = "Genre";
  };
  const cellKey = /^([A-Z]+)1$/;
  const sheet = {
    getMaxColumns: () => row.length,
    getMaxRows: () => 2,
    getLastRow: () => lastRow,
    getRange: (r: string | number, c = 1, _rows = 1, width = 1) => {
      const match = typeof r === "string" && cellKey.exec(r);
      const column = match
        ? [...match[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)
        : c;
      const values = r === 2 ? row : header;
      const write = (value: unknown) => {
        assert.equal(r, 2);
        row[column - 1] = value;
        lastRow = 2;
      };
      return {
        getValue: () => values[column - 1],
        getValues: () => [values.slice(column - 1, column - 1 + width)],
        setValue: write,
        setValues: (values: unknown[][]) => {
          assert.equal(r, 2);
          row.splice(column - 1, values[0].length, ...values[0]);
          lastRow = 2;
        },
        setNumberFormat: (format: string) => {
          assert.deepEqual([r, column, format], [2, 1, "dd/mm/yyyy"]);
          assert.equal(typeof row[0], "number");
          row[0] = new Date((Number(row[0]) - 25569) * 86_400_000);
        },
        setRichTextValue: write,
        clearContent: () => write(""),
      };
    },
  };
  const book = {
    getSheetByName: (name: string) => (name === "Bookings" ? sheet : null),
    getSpreadsheetTimeZone: () => "Europe/Copenhagen",
  };
  const properties = new Map([
    ["API_SECRET", secret],
    ["STAGEBOOK_ENVIRONMENT", "staging"],
    ["STAGEBOOK_APP_ORIGIN", origin],
    ["SPREADSHEET_ID", "test-workbook"],
    ["STAGEBOOK_STAGING_WORKBOOK_ID", "test-workbook"],
    ["STAGEBOOK_STAGING_MAIL_TO", "played@example.test,absent@example.test"],
  ]);
  const props = {
    getProperty: (key: string) => properties.get(key) ?? null,
    setProperty: (key: string, value: string) => properties.set(key, value),
    deleteProperty: (key: string) => properties.delete(key),
  };
  const blob = {
    getBytes: () => pdf,
    setContentType: (type: string) => {
      assert.equal(type, "application/pdf");
      return blob;
    },
    setName: (name: string) => {
      assert.equal(name, "DMF_Standardkontrakt.pdf");
      return blob;
    },
  };
  const context = {
    book,
    props,
    seedHeaders,
    Date,
    MailApp: {
      getRemainingDailyQuota: () => 100,
      sendEmail: (message: (typeof emails)[number]) => {
        assert.match(message.to, /@example\.test$/);
        assert.ok(!message.body.includes("https://dmf-eta.vercel.app"));
        emails.push(message);
      },
    },
    PropertiesService: { getScriptProperties: () => props },
    UrlFetchApp: {
      fetch: (url: string, opts: { followRedirects: boolean }) => {
        assert.equal(new URL(url).origin, origin);
        assert.equal(new URL(url).pathname, "/legal/DMF_Standardkontrakt.pdf");
        assert.equal(opts.followRedirects, false);
        return { getResponseCode: () => 200, getBlob: () => blob };
      },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: "SHA_256" },
      computeDigest: (_algorithm: string, content: Buffer) =>
        Array.from(createHash("sha256").update(content).digest()),
      computeHmacSha256Signature: (message: string, key: string) =>
        Array.from(createHmac("sha256", key).update(message).digest()),
      formatDate: (date: Date, zone: string, format: string) => {
        assert.equal(format, "yyyy-MM-dd");
        return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(
          date,
        );
      },
    },
    SpreadsheetApp: {
      newRichTextValue: () => ({
        text: "",
        url: "",
        setText(text: string) {
          this.text = text;
          return this;
        },
        setLinkUrl(url: string) {
          this.url = url;
          return this;
        },
        build() {
          return { text: this.text, url: this.url };
        },
      }),
    },
  };
  const [send, project, create, rowMatches] = runInNewContext(
    script +
      "\nwriteBookingState = (_book, state) => { state.revision++; };" +
      "\nseedHeaders(BOOKING_OPERATIONS_HEADERS, BOOKING_WORKFLOW_HEADERS);" +
      "\n[(state) => processBookingMail(book, state, props), (state) => refreshBookingProjection(book, state)," +
      " (state, data) => { appendStagebookBooking(book, book.getSheetByName('Bookings'), data); syncAndQueueBookingMail(book, state, props); }," +
      " (state, id) => sheetBookingMatches(book, state, id)];",
    context,
  ) as [
    (state: Workspace) => {
      state: Workspace;
      delivery: { sent: number; failed: number };
    },
    (state: Workspace) => void,
    (state: Workspace, data: BookingInput) => void,
    (state: Workspace, id: string) => boolean,
  ];
  return {
    dispatch: send,
    create,
    rowMatches,
    project: (state: Workspace) => {
      project(state);
      return {
        allMusiciansPaid: row[1],
        workflow: row[43],
        action: row[44] || undefined,
      };
    },
    emails,
    attachment: blob,
  };
}
