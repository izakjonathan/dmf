import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { venueConditions, venueDataProtection } from "./contract-conditions.ts";
import { contractLogo } from "./contract-logo.ts";
import type { ContractOffer, SignedContract } from "./model.ts";

/** Everything the contract prints. CPR and bank details are deliberately not part of it. */
export type ContractPdfInput = {
  id: string;
  offer: Omit<ContractOffer, "performerEmail" | "template">;
  performer: SignedContract["performer"];
  performerSigner?: string;
  performerSignedAt?: string;
};

const W = 595.28, H = 841.89, M = 44, INNER = W - M * 2, FOOT = 58;
const ink = rgb(0.047, 0.043, 0.063), soft = rgb(0.37, 0.36, 0.41), rule = rgb(0.84, 0.84, 0.86);
const blue = rgb(0.102, 0.118, 0.227), white = rgb(1, 1, 1), pale = rgb(0.945, 0.949, 0.969);

const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(iso + "T00:00:00Z"));
const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(iso + "T00:00:00Z"));
const stamp = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Copenhagen" })
    .format(new Date(iso));
const kroner = (ore: number) =>
  new Intl.NumberFormat("da-DK", { minimumFractionDigits: ore % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(ore / 100) + " kr.";

// Written out in full so the build can see which files the server needs.
const fontFiles = () => [
  readFile(join(process.cwd(), "public/fonts/contract-regular.ttf")),
  readFile(join(process.cwd(), "public/fonts/contract-semibold.ttf")),
  readFile(join(process.cwd(), "public/fonts/contract-display.ttf")),
];

export async function contractPdf(input: ContractPdfInput): Promise<Uint8Array> {
  const { offer, performer } = input;
  const { organizer } = offer;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regular, semibold, display] = await Promise.all(
    fontFiles().map(async (file) => doc.embedFont(await file, { subset: true })),
  );
  const glyphs = new Set(regular.getCharacterSet());
  // A character the font cannot draw would print as an empty box, so it is replaced by a plain letter or "?".
  const clean = (value: string) =>
    Array.from(value.normalize("NFC").replace(/\r\n?/g, "\n").replace(/\t/g, " "), (char) => {
      if (char === "\n" || glyphs.has(char.codePointAt(0)!)) return char;
      const plain = char.normalize("NFD").replace(/\p{M}/gu, "");
      return plain && Array.from(plain).every((c) => glyphs.has(c.codePointAt(0)!)) ? plain : /\p{M}|\p{Cf}|\p{Cc}|\p{Extended_Pictographic}/u.test(char) ? "" : "?";
    }).join("");

  function wrap(value: string, font: PDFFont, size: number, width: number) {
    const fits = (line: string) => font.widthOfTextAtSize(line, size) <= width;
    const lines: string[] = [];
    for (const paragraph of clean(value).split("\n")) {
      let line = "";
      for (let word of paragraph.split(/ +/)) {
        if (fits(line ? line + " " + word : word)) { line = line ? line + " " + word : word; continue; }
        if (line) lines.push(line);
        while (!fits(word)) {
          let cut = word.length - 1;
          while (cut > 1 && !fits(word.slice(0, cut))) cut--;
          lines.push(word.slice(0, cut));
          word = word.slice(cut);
        }
        line = word;
      }
      lines.push(line);
    }
    return lines;
  }

  let page!: PDFPage;
  let y = 0;
  const nextPage = () => {
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const room = (height: number) => { if (y - height < FOOT) nextPage(); };
  const line = (value: string, x: number, at: number, font: PDFFont, size: number, color = ink) =>
    page.drawText(value, { x, y: at, size, font, color });
  const heading = (title: string, keep = 40) => {
    room(keep + 26);
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: blue });
    line(title, M, y - 18, semibold, 11.5, blue);
    y -= 34;
  };
  /** Label above value, side by side in columns. Returns after the tallest one. */
  const facts = (items: [string, string][], columns: number) => {
    const gap = 18, width = (INNER - gap * (columns - 1)) / columns;
    for (let i = 0; i < items.length; i += columns) {
      const row = items.slice(i, i + columns).map(([label, value]) => [label, wrap(value, regular, 10.5, width)] as const);
      const height = 14 + Math.max(...row.map(([, lines]) => lines.length)) * 14;
      room(height);
      row.forEach(([label, lines], column) => {
        const x = M + column * (width + gap);
        line(label, x, y - 8, regular, 8.5, soft);
        lines.forEach((text, n) => line(text, x, y - 23 - n * 14, regular, 10.5));
      });
      y -= height + 12;
    }
  };
  const text = (value: string, size = 10.5, leading = 14.5, color = ink, x = M, width = INNER) => {
    for (const part of wrap(value, regular, size, width)) {
      room(leading);
      line(part, x, y - size + 1, regular, size, color);
      y -= leading;
    }
  };

  // Header band
  nextPage();
  const act = offer.bookingAct || performer.band || performer.name;
  let size = 40;
  let title = wrap(act, display, size, INNER);
  while (size > 20 && (title.length > 2 || title.some((part) => display.widthOfTextAtSize(part, size) > INNER) || (title.length > 1 && size > 30)))
    title = wrap(act, display, (size -= 2), INNER);
  title = title.slice(0, 3);
  const band = 152 + title.length * size * 1.02;
  page.drawRectangle({ x: 0, y: H - band, width: W, height: band, color: blue });
  const logoWidth = 132;
  page.drawSvgPath(contractLogo.path, { x: M, y: H - 34, scale: logoWidth / contractLogo.width, color: white });
  const kind = "Performance contract";
  line(kind, W - M - semibold.widthOfTextAtSize(kind, 11.5), H - 46, semibold, 11.5, white);
  title.forEach((part, n) => line(part, M, H - 106 - size * 0.8 - n * size * 1.02, display, size, white));
  const times = offer.start && offer.end
    ? ` · ${offer.start}–${offer.end}${offer.end < offer.start ? " (ends next day)" : ""}` : "";
  line(longDate(offer.performanceDate) + times, M, H - band + 20, regular, 13, white);
  y = H - band - 24;

  // Parties
  const half = (INNER - 18) / 2;
  const party = (label: string, name: string, rows: string[]) => ({
    label, name: wrap(name, semibold, 12.5, half), rows: rows.filter(Boolean).flatMap((row) => wrap(row, regular, 10, half)),
  });
  const parties = [
    party("Venue", organizer.legalName, [organizer.address, "CVR " + organizer.cvr, organizer.email, organizer.phone]),
    party("Performer", performer.name, [performer.address, performer.cvr ? "CVR " + performer.cvr : "", performer.email, performer.phone]),
  ];
  parties.forEach((item, column) => {
    const x = M + column * (half + 18);
    let at = y - 8;
    line(item.label, x, at, regular, 8.5, soft);
    at -= 18;
    for (const part of item.name) { line(part, x, at, semibold, 12.5); at -= 15; }
    for (const part of item.rows) { line(part, x, at, regular, 10); at -= 13.5; }
  });
  y -= 32 + Math.max(...parties.map((item) => item.name.length * 15 + item.rows.length * 13.5));

  heading("Performance");
  const check = offer.soundcheck || (offer.soundcheckRequired === "Yes" ? "Yes, time to be agreed" : offer.soundcheckRequired === "No" ? "Not needed" : "");
  facts(([
    ["Place", organizer.address.replace(/,\s*(?=\d{4}\b)/, "\n")],
    ["Band", performer.band && performer.band !== act ? performer.band : ""],
    ["Genre", offer.genre],
    ["Get-in", offer.getIn],
    ["Soundcheck", check],
    ["Playing time", offer.sets && offer.minutesPerSet ? `${offer.sets} × ${offer.minutesPerSet} minutes` : "To be agreed"],
    ["Musicians in the act", offer.bookedMusicians ? String(offer.bookedMusicians) : ""],
  ] as [string, string | undefined][]).filter((item): item is [string, string] => Boolean(item[1])), 3);

  // Fee
  y -= 2;
  room(74);
  page.drawRectangle({ x: M, y: y - 66, width: INNER, height: 66, color: pale });
  line("Fee to the performer", M + 16, y - 20, regular, 8.5, soft);
  line(kroner(offer.fee), M + 16, y - 48, display, 25, blue);
  const payX = M + 222, payWidth = W - M - 16 - payX;
  line("Payment", payX, y - 20, regular, 8.5, soft);
  wrap(`${offer.paymentType || "Bank transfer"} ${offer.payOn ? "on " + shortDate(offer.payOn) : "on the first working day after the performance"}`, regular, 10.5, payWidth)
    .slice(0, 2).forEach((part, n) => line(part, payX, y - 36 - n * 14, regular, 10.5));
  y -= 88;

  const special = offer.specialTerms?.trim();
  heading("Special agreements");
  text(special || "None.", 10.5, 14.5, special ? ink : soft);
  y -= 16;
  if (offer.requests?.trim()) {
    heading("Requests (wishes, not agreed terms)");
    text(offer.requests.trim());
    y -= 16;
  }

  // Signatures stay together
  heading("Signatures", 108);
  text("By signing, both parties accept the details above and the conditions that follow.", 10, 14);
  y -= 8;
  const signatures = [
    ["For the venue", offer.organizerSignedAt ? offer.organizerSigner : "", offer.organizerSignedAt],
    ["Performer", input.performerSignedAt ? input.performerSigner : "", input.performerSignedAt],
  ] as const;
  signatures.forEach(([label, name, at], column) => {
    const x = M + column * (half + 18);
    line(label, x, y - 8, regular, 8.5, soft);
    if (name && at) {
      let nameSize = 17;
      while (nameSize > 9 && semibold.widthOfTextAtSize(clean(name), nameSize) > half) nameSize -= 0.5;
      line(clean(name), x, y - 34, semibold, nameSize);
      line(`Signed electronically ${stamp(at)}`, x, y - 56, regular, 8.5, soft);
    } else line(`Not signed yet. Sign by ${shortDate(offer.returnBy)}.`, x, y - 56, regular, 8.5, soft);
    page.drawLine({ start: { x, y: y - 43 }, end: { x: x + half, y: y - 43 }, thickness: 0.75, color: blue });
  });

  // Conditions
  nextPage();
  line("Conditions", M, y - 22, display, 26, blue);
  y -= 48;
  venueConditions.forEach(([name, body], n) => {
    const lines = wrap(body, regular, 9.5, INNER - 124);
    const height = Math.max(1, lines.length) * 12.8 + 13;
    room(height);
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.75, color: rule });
    line(`${n + 1}. ${name}`, M, y - 15, semibold, 9.5);
    lines.forEach((part, i) => line(part, M + 124, y - 15 - i * 12.8, regular, 9.5));
    y -= height;
  });
  y -= 14;
  heading("Data protection");
  for (const part of venueDataProtection) { text(part, 9, 12); y -= 4; }

  const pages = doc.getPages();
  pages.forEach((sheet, n) => {
    const right = `Page ${n + 1} of ${pages.length}`;
    sheet.drawText("Contract " + clean(input.id), { x: M, y: 30, size: 8, font: regular, color: soft });
    sheet.drawText(right, { x: W - M - regular.widthOfTextAtSize(right, 8), y: 30, size: 8, font: regular, color: soft });
  });
  doc.setTitle(clean(`${kind}: ${act}, ${offer.performanceDate}`));
  doc.setAuthor(clean(organizer.legalName));
  doc.setLanguage("en");
  return doc.save();
}
