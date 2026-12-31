import { bandPicture } from "./band-gradient.ts";
import { bookingSlot } from "./booking-basics.ts";
import type { Booking, BookingMail } from "./bookings.ts";
import { money } from "./basics.ts";
import type { ContractOffer, Workspace } from "./model.ts";

/**
 * The designed version of an outbox email. The plain text in `mail.body` stays the source of the links and is
 * always sent beside it. Returns undefined when an email cannot be designed; the text is then sent alone.
 *
 * Mail apps read neither CSS variables nor web fonts, so the blue palette of app/control.css is repeated here.
 */
const light = {
  canvas: "#e4e8f1", surface: "#ffffff", raised: "#eef1f8", text: "#10131b", muted: "#4d5464",
  accent: "#1c36d8", onAccent: "#ffffff", ink: "#10131b", onInk: "#ffffff", onInkSoft: "#c3c9d8",
};
const dark = {
  canvas: "#0c0f18", surface: "#171b27", raised: "#232938", text: "#f2f4fa", muted: "#a7afc1",
  accent: "#86a2ff", onAccent: "#0a1030", ink: "#050710", onInk: "#f2f4fa", onInkSoft: "#b4bccd",
};
const font = "font-family:Allo,'Helvetica Neue',Helvetica,Arial,sans-serif;";

type Fact = { label: string; value: string; strong?: boolean };
type Letter = {
  title: string;
  lead: string;
  facts?: Fact[];
  action?: { label: string; url: string };
  /** A second link that is meant to be passed on, shown in full so it can be copied. */
  share?: { title: string; text: string; url: string };
  notes?: string[];
};

const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function day(value: string | undefined) {
  const date = new Date(value + "T12:00:00Z");
  if (!value || Number.isNaN(date.getTime())) return value ?? "";
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

const times = (slot: { start?: string; end?: string } | undefined) =>
  slot?.start ? slot.start + (slot.end ? "–" + slot.end : "") : "";

/** Links to this site only, with the line that introduces each one. */
function links(body: string, origin: string) {
  const lines = body.split("\n").map(line => line.trim()).filter(Boolean);
  return lines.flatMap((line, index) => line.startsWith(origin) && !/\s/.test(line) && /^(?:$|\/)/.test(line.slice(origin.length))
    ? [{ url: line, before: lines[index - 1] ?? "" }] : []);
}

function offerFor(state: Workspace, mail: BookingMail, booking: Booking | undefined): ContractOffer | undefined {
  if (mail.kind === "receipt") return state.contracts?.find(item => mail.id === "receipt:" + item.id)?.offer;
  const member = booking?.members.find(item => item.id === mail.memberId);
  return state.invites.find(item => mail.id === "manual-contract:" + item.id || mail.id === "contract:" + item.id ||
    (mail.kind === "reminder" && item.id === member?.contractId))?.offer;
}

function letterFor(state: Workspace, mail: BookingMail, origin: string, attached: boolean): Letter | undefined {
  const booking = state.bookings?.find(item => item.id === mail.bookingId);
  const found = links(mail.body, origin);
  const venue = state.venue.name || "The venue";
  const act = booking?.act ?? "";
  const facts = (extra: (Fact | false | undefined)[] = []): Fact[] => [
    { label: "Date", value: day(booking?.date) },
    { label: "On stage", value: times(booking && bookingSlot(booking)) },
    ...extra.filter(item => item !== false && item !== undefined),
  ].filter(item => item.value);
  const contactLink = found.find(item => /contact/i.test(item.before))?.url;
  const musicianLink = found.find(item => /musician/i.test(item.before))?.url;
  const share = musicianLink ? {
    title: "Link for the musicians",
    text: "Send this link to everyone who is playing. Each musician adds their own details.", url: musicianLink,
  } : undefined;

  if (mail.kind === "contract" || mail.kind === "receipt" || (mail.kind === "reminder" && mail.memberId)) {
    const offer = offerFor(state, mail, booking);
    const url = found[0]?.url;
    if (!offer || !url) return undefined;
    const host = offer.organizer.name || venue;
    const terms: Fact[] = [
      { label: "Your fee", value: money(offer.fee), strong: true },
      { label: "Date", value: day(offer.performanceDate) },
      { label: "On stage", value: times(offer) },
      { label: "Payment date", value: day(offer.payOn) },
    ].filter(item => item.value);
    const name = offer.bookingAct || act;
    if (mail.kind === "receipt") return {
      title: "Your signed contract",
      lead: `You and ${host} have both signed the contract${name ? ` for ${name}` : ""}. Keep it for your records.`,
      facts: terms, action: { label: "Open the contract", url },
      notes: [...(attached ? ["The signed contract is attached as a PDF."] : []), "The link is private and works for one year."],
    };
    const deadline = offer.returnBy ? `Please sign by ${day(offer.returnBy)}.` : "";
    return {
      title: mail.kind === "reminder" ? "Your contract is waiting for you" : "Your contract is ready to sign",
      lead: [`${host} has a contract for you${name ? ` for ${name}` : ""}.`, "Check the terms, then sign with your name.", deadline].filter(Boolean).join(" "),
      facts: terms, action: { label: "Review and sign", url },
      notes: [...(attached ? ["The contract is attached as a PDF."] : []), "The link is private. Please don’t forward it."],
    };
  }
  if (!booking) return undefined;
  if (mail.kind === "invitation") return contactLink ? {
    title: act, lead: `${venue} has booked you. Add your show details, then send the musicians their link.`,
    facts: facts(), action: { label: "Add show details", url: contactLink }, share,
    notes: ["The button is your private link. Pass on only the link for the musicians."],
  } : undefined;
  if (mail.kind === "reminder") return contactLink ? {
    title: "Your booking isn’t complete yet",
    lead: `${venue} still needs the show details or some of the musicians for ${act}.`,
    facts: facts(), action: { label: "Complete the show details", url: contactLink }, share,
    notes: ["The button is your private link. Pass on only the link for the musicians."],
  } : undefined;
  if (mail.kind === "verification") return found[0] ? {
    title: "Open your musician details",
    lead: `Use the button to enter or update your details for ${act}. It works for 30 minutes.`,
    facts: facts(), action: { label: "Open my details", url: found[0].url },
    notes: ["The link is private. Please don’t forward it.", "Every musician must register before playing."],
  } : undefined;
  if (mail.kind === "bank") return found[0] ? {
    title: "Your bank details are missing",
    lead: `${venue} is ready to pay you for ${act}. Add the account the money should go to.`,
    facts: facts(), action: { label: "Add bank details", url: found[0].url },
    notes: ["The link is only for you and works once, for 7 days.", "You are asked for an account number and nothing else, never a password or a card."],
  } : undefined;
  if (mail.kind === "approval") return found[0] ? {
    title: `${act} is ready for you to approve`,
    lead: "The musicians have completed the booking details. Review the lineup, times and fees, then approve and sign.",
    facts: facts(), action: { label: "Open Stagebook", url: found[0].url },
  } : undefined;
  if (mail.kind === "amendment") {
    const previous = /^Previously booked as .+$/m.exec(mail.body)?.[0]
      .replace(/\d{4}-\d{2}-\d{2}(?=\.$)/, value => day(value));
    return {
      title: "Your booking has changed",
      lead: [`These are the current details for ${act}.`, previous].filter(Boolean).join(" "),
      facts: facts([{ label: "Fee per musician", value: money(booking.fee) }, { label: "Payment date", value: day(booking.dueOn) }]),
      action: contactLink ? { label: "Open the booking", url: contactLink }
        : musicianLink ? { label: "Open the booking", url: musicianLink } : undefined,
      share: contactLink ? share : undefined,
      notes: contactLink ? ["The button is your private link. Pass on only the link for the musicians."] : undefined,
    };
  }
  if (mail.kind === "cancellation") return {
    title: "Your booking is cancelled",
    lead: `The booking for ${act} on ${day(booking.date)} has been cancelled. Questions? Contact ${venue}.`,
  };
  return undefined;
}

/** Two tiles per row. The colour sits on the cells themselves, so both are as tall as the tallest. */
function factRows(facts: Fact[]) {
  const cell = (fact: Fact | undefined) => {
    if (!fact) return `<td width="49%">&nbsp;</td>`;
    const [box, label, value] = fact.strong ? ["ink", "ink-soft", "ink-text"] : ["raised", "muted", "text"];
    const [ground, soft, full] = fact.strong ? [light.ink, light.onInkSoft, light.onInk] : [light.raised, light.muted, light.text];
    return `<td class="${box}" width="49%" valign="top" bgcolor="${ground}" style="padding:14px 16px;border-radius:14px;background:${ground};">
<p class="${label}" style="margin:0 0 2px;${font}font-size:14px;line-height:20px;color:${soft};">${escape(fact.label)}</p>
<p class="${value}" style="margin:0;${font}font-size:18px;line-height:24px;font-weight:700;color:${full};">${escape(fact.value)}</p></td>`;
  };
  let rows = "";
  for (let i = 0; i < facts.length; i += 2)
    rows += `<tr>${cell(facts[i])}<td width="2%" style="width:12px;font-size:0;">&nbsp;</td>${cell(facts[i + 1])}</tr><tr><td colspan="3" height="12" style="height:12px;font-size:0;line-height:0;">&nbsp;</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;">${rows}</table>`;
}

const copyLink = (url: string) =>
  `<a class="link" href="${escape(url)}" style="color:${light.accent};word-break:break-all;">${escape(url)}</a>`;

export function mailHtml(state: Workspace, mail: BookingMail, { origin, attached = false }: { origin: string; attached?: boolean }) {
  const letter = letterFor(state, mail, origin, attached);
  if (!letter) return undefined;
  const { venue } = state;
  const { action, share, facts, notes } = letter;
  const band = mail.bookingId ? state.bookings?.find((booking) => booking.id === mail.bookingId) ?? { id: mail.bookingId } : undefined;
  // The point is in the address too, so a mail program that kept an older cut-out fetches the new one.
  const photo = band && "photo" in band && band.photo ? band.photo + "-wide" + (band.photoFocus ? `?${band.photoFocus.x}-${band.photoFocus.y}` : "") : "";
  // Email programs cannot show a drawing, so the logo is a picture. The first has the page colour behind it, so it can be read where a program darkens the page by itself.
  const logo = escape(origin + "/mail/stagebook");
  const picture = band ? `${origin}/api/band-picture/${photo || bandPicture(band)}` : "";
  const paragraph = (text: string, size = 17, tone: "text" | "muted" = "text") =>
    `<p class="${tone}" style="margin:12px 0 0;${font}font-size:${size}px;line-height:${size + 9}px;color:${light[tone]};">${text}</p>`;
  const sender = [venue.name, venue.address, venue.email].filter(Boolean).map(escape).join("<br>");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${escape(mail.subject)}</title>
<style>
:root{color-scheme:light dark}
a{text-underline-offset:3px}
@media (max-width:480px){.pad{padding:24px 20px 28px!important}.title{font-size:28px!important;line-height:32px!important}}
@media (prefers-color-scheme:dark){
.logo{display:none!important}.logo-dark{display:block!important}
.canvas{background:${dark.canvas}!important}.surface{background:${dark.surface}!important}.raised{background:${dark.raised}!important}.ink{background:${dark.ink}!important}
.text{color:${dark.text}!important}.muted{color:${dark.muted}!important}.ink-text{color:${dark.onInk}!important}.ink-soft{color:${dark.onInkSoft}!important}.link{color:${dark.accent}!important}
.button{background:${dark.accent}!important}.button a{color:${dark.onAccent}!important}}
</style></head>
<body class="canvas" style="margin:0;padding:0;background:${light.canvas};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;">${escape(letter.lead)}</div>
<table role="presentation" class="canvas" width="100%" cellpadding="0" cellspacing="0" bgcolor="${light.canvas}" style="background:${light.canvas};"><tr><td align="center" style="padding:20px 12px 32px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
<tr><td style="padding:0 8px 14px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td class="text" style="${font}font-size:20px;line-height:24px;font-weight:700;color:${light.text};"><img class="logo" src="${logo}.png" width="100" height="20" alt="Stagebook" style="display:block;border:0;"><!--[if !mso]><!--><img class="logo-dark" src="${logo}-dark.png" width="100" height="20" alt="" style="display:none;border:0;"><!--<![endif]--></td>
<td class="muted" align="right" style="${font}font-size:14px;line-height:20px;color:${light.muted};">${escape(venue.name)}</td></tr></table></td></tr>
${picture ? `<tr><td style="font-size:0;line-height:0;"><img src="${escape(picture)}" width="600" alt="" style="display:block;width:100%;height:auto;border:0;border-radius:24px 24px 0 0;"></td></tr>` : ""}
<tr><td class="surface pad" bgcolor="${light.surface}" style="padding:32px 32px 36px;background:${light.surface};border-radius:${picture ? "0 0 24px 24px" : "24px"};">
<h1 class="title text" style="margin:0;${font}font-size:34px;line-height:38px;font-weight:700;letter-spacing:-1px;color:${light.text};">${escape(letter.title)}</h1>
${paragraph(escape(letter.lead))}
${facts?.length ? factRows(facts) : ""}
${action ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;"><tr><td class="button" align="center" bgcolor="${light.accent}" style="background:${light.accent};border-radius:16px;"><a href="${escape(action.url)}" style="display:block;padding:18px 20px;${font}font-size:18px;line-height:22px;font-weight:700;color:${light.onAccent};text-decoration:none;">${escape(action.label)}</a></td></tr></table>` : ""}
${(notes ?? []).map(note => paragraph(escape(note), 15, "muted")).join("\n")}
${share ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td class="raised" bgcolor="${light.raised}" style="padding:18px 20px;background:${light.raised};border-radius:16px;">
<h2 class="text" style="margin:0;${font}font-size:18px;line-height:24px;font-weight:700;color:${light.text};">${escape(share.title)}</h2>
<p class="muted" style="margin:4px 0 10px;${font}font-size:15px;line-height:22px;color:${light.muted};">${escape(share.text)}</p>
<p style="margin:0;${font}font-size:15px;line-height:22px;">${copyLink(share.url)}</p></td></tr></table>` : ""}
</td></tr>
<tr><td class="muted" style="padding:20px 8px 0;${font}font-size:14px;line-height:21px;color:${light.muted};">
${action ? `<p style="margin:0 0 16px;">Button not working? Open this link:<br>${copyLink(action.url)}</p>` : ""}
<p style="margin:0;">${sender}</p>
</td></tr></table></td></tr></table></body></html>`;
}
