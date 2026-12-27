"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { money } from "@/lib/model";
import { bookingDestination } from "@/lib/workflow-copy";
import { request, type Account, type View } from "./BookingParts";
import { chevron } from "./CalmBookings";
import type { SensitiveDetails } from "./RevealSensitive";

type Member = View["members"][number];
const unavailable = "Could not get the payment details. Reload the page and try again.";
const kr = (minor: number) => money(minor).replace(/\s*kr\.$/u, "");
const hasDetails = (member: Member, account?: Account) => member.paymentType === "Cash" ||
  Boolean(account && (member.paymentType === "Mobilepay" ? account.mobilePayNumber : account.iban || account.registration && account.account));

/** What else is worth knowing about one fee. */
export type PayFacts = { show: string; email: string; phone?: string; before: string; message: string };

/** What the page must warn about before a payment is saved. */
export type PayWarnings = { missing: Member[]; changed: Member[] };

const fullDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * One act on Payments: who to pay, and a tick for each fee that has been paid. Pressing a musician opens where the money goes and what it is for.
 * The page only knows whether bank details exist. The numbers load when someone opens them, which is logged, and are gone when the page is left.
 */
export function PayAct({ booking, members, chosen, onToggle, onChecked, facts, onViewContract, onPaid, hasNext, busy, start, onStarted, children }: {
  booking: View;
  members: Member[];
  chosen: (member: Member) => boolean;
  onToggle: (member: Member) => void;
  /** Told who has no bank details on file and whose have changed, once that is known. */
  onChecked: (warnings: PayWarnings) => void;
  facts: (member: Member) => PayFacts;
  onViewContract?: (id: string) => void;
  /** Opens the record window for this one fee. */
  onPaid: (member: Member) => void;
  /** Whether another fee waits after this one. */
  hasNext: boolean;
  busy: boolean;
  /** The musician to open now, after the one before was saved. */
  start?: string;
  onStarted: () => void;
  /** The act, the night and the date to pay by. */
  children: ReactNode;
}) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [open, setOpen] = useState<string[]>([]);
  const [full, setFull] = useState<Record<string, SensitiveDetails>>({});
  const [error, setError] = useState("");
  const latest = useRef({ members, onChecked });
  latest.current = { members, onChecked };
  const list = useRef<HTMLUListElement>(null);
  const [copied, setCopied] = useCopied(booking.id);
  const ids = members.map(({ id }) => id).join(":");

  async function load() {
    const found: Account[] = (await request(undefined, "?accounts=" + encodeURIComponent(booking.id))).accounts;
    setAccounts(found);
    const of = (member: Member) => found.find((account) => account.memberId === member.id);
    latest.current.onChecked({ missing: latest.current.members.filter((member) => !hasDetails(member, of(member))), changed: latest.current.members.filter((member) => of(member)?.changedSince) });
    return found;
  }
  useEffect(() => {
    setFull({}); setOpen([]);
    // Not being able to look this up is only worth a message when someone asks for the details.
    load().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id, ids]);

  function close(which: Member[]) {
    const closed = which.map(({ id }) => id);
    setOpen((value) => value.filter((id) => !closed.includes(id)));
    setFull((value) => Object.fromEntries(Object.entries(value).filter(([id]) => !closed.includes(id))));
    setError("");
  }
  async function show(which: Member[]) {
    setError("");
    setOpen((value) => [...new Set([...value, ...which.map(({ id }) => id)])]);
    try {
      const found = accounts ?? await load();
      const known = which.filter((member) => !full[member.id] && member.paymentType !== "Cash" && hasDetails(member, found.find((account) => account.memberId === member.id)));
      const loaded = await Promise.all(known.map(async (member) => {
        const response = await fetch("/api/sensitive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: booking.id, memberId: member.id }) });
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        if (!Object.values(result.details ?? {}).some(Boolean)) throw Error(unavailable);
        return [member.id, result.details as SensitiveDetails] as const;
      }));
      setFull((value) => ({ ...value, ...Object.fromEntries(loaded) }));
    } catch (cause) { close(which); setAccounts(undefined); setError((cause as Error).message || unavailable); }
  }

  // Declared after the effect above, which closes everyone when the list gets shorter.
  useEffect(() => {
    const member = members.find(({ id }) => id === start);
    if (!member) return;
    onStarted();
    void show([member]);
    const row = list.current?.querySelector<HTMLElement>(`[data-member="${member.id}"]`);
    row?.scrollIntoView({ block: "center" });
    row?.querySelector<HTMLElement>(".pay-row > button")?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, ids]);

  const everyone = members.every(({ id }) => open.includes(id));
  return <section className="desk-card pay-act" aria-labelledby={"pay-" + booking.id}>
    <header>
      {children}
      <button type="button" className="desk-soft pay-show" aria-expanded={everyone}
        onClick={() => everyone ? close(members) : void show(members)}>{everyone ? "Hide payment details" : "Show payment details"}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </header>
    <ul ref={list}>
      {members.map((member) => {
        const account = accounts?.find((value) => value.memberId === member.id), details = full[member.id];
        const isOpen = open.includes(member.id), lacks = accounts && !hasDetails(member, account), more = isOpen ? facts(member) : undefined;
        const mark = (label: string) => ({ label, done: copied[member.id]?.includes(label), onCopied: () => setCopied(member.id, label) });
        return <li key={member.id} data-member={member.id} data-open={isOpen || undefined}>
          <div className="pay-row" data-on={chosen(member) || undefined}>
            <label><input type="checkbox" aria-label={member.name + ", paid"} checked={chosen(member)} onChange={() => onToggle(member)} /></label>
            <button type="button" aria-expanded={isOpen} onClick={() => isOpen ? close([member]) : void show([member])}>
              <span>{member.name}</span><b>{kr(member.amount)} kr.</b>{chevron("right")}
            </button>
          </div>
          {lacks && <p className="pay-missing">Bank details are missing. {(account?.email || member.email)
            ? <>Ask <a href={"mailto:" + (account?.email || member.email)}>{account?.email || member.email}</a> before you pay.</> : "Ask the musician before you pay."}</p>}
          {account?.changedSince && <p className="pay-missing"><b>New bank account</b> since the last payment on {fullDay.format(new Date(account.changedSince + "T12:00:00Z"))}. Call {member.name} on a number you already know before you pay.</p>}
          {more && <div className="pay-more" role="group" aria-label={"Payment details for " + member.name}>
            {details ? <div className="pay-details">
              <Copy {...mark("Name")} value={account?.name ?? member.name} />
              {account?.cvr && <Copy {...mark("CVR")} value={account.cvr} />}
              {member.paymentType === "Mobilepay" ? <Copy {...mark("MobilePay")} value={details.mobilePayNumber} />
                : details.iban ? <Copy {...mark("IBAN")} value={details.iban} />
                : <><Copy {...mark("Reg. no.")} value={details.registration} /><Copy {...mark("Account")} value={details.account} /></>}
              <Copy {...mark("Amount")} value={(member.amount / 100).toFixed(2).replace(".", ",")} shown={kr(member.amount) + " kr."} />
              <Copy {...mark("Message")} value={more.message} />
            </div> : !lacks && member.paymentType !== "Cash" && <p role="status">Getting the bank details…</p>}
            <button type="button" className="calm-primary" disabled={busy} onClick={() => onPaid(member)}>{hasNext ? "Paid, next" : "Paid"}</button>
            <dl>
              <div><dt>Payment for</dt><dd>{more.show}</dd></div>
              <div><dt>Contract</dt><dd>{member.signatureStatus}</dd></div>
              <div><dt>Contact</dt><dd>{more.email && <a href={"mailto:" + more.email}>{more.email}</a>}{more.phone && <a href={"tel:" + more.phone.replace(/\s/g, "")}>{more.phone}</a>}</dd></div>
              <div><dt>Paid before</dt><dd>{more.before}</dd></div>
            </dl>
            <div className="pay-links">
              {member.signed && member.contractId && onViewContract && <button type="button" className="desk-soft" onClick={() => onViewContract(member.contractId!)}>View contract</button>}
              <a className="desk-soft" href={bookingDestination(booking.id)}>Open booking</a>
            </div>
          </div>}
        </li>;
      })}
    </ul>
  </section>;
}

/** Which boxes have been copied, so the place is kept after a trip to the bank. Only the names of the boxes are kept, never the numbers, and only until the tab is closed. */
function useCopied(bookingId: string) {
  const key = "stagebook-copied:" + bookingId;
  const [copied, setCopied] = useState<Record<string, string[]>>({});
  useEffect(() => { try { setCopied(JSON.parse(sessionStorage.getItem(key) ?? "{}")); } catch { /* Only a convenience. */ } }, [key]);
  return [copied, (memberId: string, label: string) => {
    const next = { ...copied, [memberId]: [...new Set([...copied[memberId] ?? [], label])] };
    setCopied(next);
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* Only a convenience. */ }
  }] as const;
}

/** One value to put into the bank. Pressing it copies it, and it stays marked. */
function Copy({ label, value, shown = value, done, onCopied }: { label: string; value?: string; shown?: string; done?: boolean; onCopied: () => void }) {
  const [said, setSaid] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!value) return null;
  return <button type="button" data-done={done || undefined} aria-label={`Copy ${label.toLowerCase()}: ${shown}${done ? ", copied" : ""}`} onClick={async () => {
    try { await navigator.clipboard.writeText(value); setSaid(done ? "Copied again" : "Copied"); onCopied(); } catch { setSaid("Not copied"); }
    clearTimeout(timer.current); timer.current = setTimeout(() => setSaid(""), 1600);
  }}><small>{label}<i role="status">{said || (done ? "Copied" : "Copy")}</i></small><b>{shown}</b></button>;
}
