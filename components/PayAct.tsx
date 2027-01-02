"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { bookingDestination } from "@/lib/workflow-copy";
import { request, type Account, type View } from "./BookingParts";
import { chevron } from "./CalmBookings";
import { RowStatus } from "./ShowRow";
import { RowFold } from "./RowFold";
import { FactRow } from "./ShowCard";
import type { SensitiveDetails } from "./RevealSensitive";
import { fullDay, noon } from "@/lib/day-format";
import { request as askServer } from "@/lib/request";
import { keptAccounts, lookUpAccounts } from "@/lib/pay-accounts";
import { kr } from "./CalmMotion";

type Member = View["members"][number];
const unavailable = "Could not get the payment details. Reload the page and try again.";
export const hasDetails = (member: Member, account?: Account) => member.paymentType === "Cash" ||
  Boolean(account && (member.paymentType === "Mobilepay" ? account.mobilePayNumber : account.iban || account.registration && account.account));

/** Who in an act has bank details. Only the end of an account number is ever in this answer. */
export const askAccounts = async (id: string): Promise<Account[]> => (await request(undefined, "?accounts=" + encodeURIComponent(id))).accounts;

/** What else is worth knowing about one fee. */
export type PayFacts = { email: string; phone?: string; before: string };

/** What the page must warn about before a payment is saved. */
export type PayWarnings = { checked: string[]; missing: Member[]; changed: Member[] };

/**
 * One act on Payments. It is folded until someone presses it, and then says who to pay, with a tick for each fee that has been paid.
 * Pressing a musician opens where the money goes and what it is for.
 * The page only knows whether bank details exist. The numbers load when someone opens a musician, which is logged, and are gone when it is closed.
 */
export function PayAct({ booking, members, chosen, onToggle, onChecked, attempt, facts, onViewContract, played, due, late }: {
  booking: View;
  members: Member[];
  chosen: (member: Member) => boolean;
  onToggle: (member: Member) => void;
  /** Told who has no bank details on file and whose have changed, once that is known. Nothing when it could not be looked up. */
  onChecked: (warnings?: PayWarnings) => void;
  /** Goes up when someone asks to look the bank details up again. */
  attempt: number;
  facts: (member: Member) => PayFacts;
  onViewContract?: (id: string) => void;
  /** The night the act played. */
  played: string;
  /** The date to pay by, and whether it has passed. */
  due: string;
  late: boolean;
}) {
  const [accounts, setAccounts] = useState(() => keptAccounts<Account[]>({ id: booking.id, members }));
  const [unfolded, setUnfolded] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const [full, setFull] = useState<Record<string, SensitiveDetails>>({});
  const [error, setError] = useState("");
  const latest = useRef({ members, onChecked });
  latest.current = { members, onChecked };
  const [copied, setCopied] = useCopied(booking.id);
  const ids = members.map(({ id }) => id).join(":");

  async function load(again = true) {
    const found = await lookUpAccounts({ id: booking.id, members }, askAccounts, again);
    tell(found);
    return found;
  }
  function tell(found: Account[]) {
    setAccounts(found);
    const of = (member: Member) => found.find((account) => account.memberId === member.id);
    latest.current.onChecked({ checked: latest.current.members.map(({ id }) => id), missing: latest.current.members.filter((member) => !hasDetails(member, of(member))), changed: latest.current.members.filter((member) => of(member)?.changedSince) });
  }
  useEffect(() => {
    setFull({}); setOpen([]);
  }, [booking.id, ids]);
  // What was known last time shows at once, so coming back to the page does not move it. It is still asked for again.
  useLayoutEffect(() => {
    const kept = keptAccounts<Account[]>({ id: booking.id, members });
    if (kept) tell(kept);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id, ids]);
  useEffect(() => {
    load(attempt > 0).catch(() => { setAccounts(undefined); latest.current.onChecked(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id, ids, attempt]);

  function close(which: Member[]) {
    const closed = which.map(({ id }) => id);
    setOpen((value) => value.filter((id) => !closed.includes(id)));
    setFull((value) => Object.fromEntries(Object.entries(value).filter(([id]) => !closed.includes(id))));
    setError("");
  }
  async function show(member: Member) {
    setError("");
    setOpen((value) => [...new Set([...value, member.id])]);
    try {
      const found = accounts ?? await load();
      if (full[member.id] || member.paymentType === "Cash" || !hasDetails(member, found.find((account) => account.memberId === member.id))) return;
      const result = await askServer("/api/sensitive", { bookingId: booking.id, memberId: member.id }, unavailable);
      if (!Object.values(result.details ?? {}).some(Boolean)) throw Error(unavailable);
      setFull((value) => ({ ...value, [member.id]: result.details }));
    } catch (cause) { close([member]); setAccounts(undefined); setError((cause as Error).message || unavailable); }
  }

  const accountOf = (member: Member) => accounts?.find((value) => value.memberId === member.id);
  const lacking = accounts ? members.filter((member) => !hasDetails(member, accountOf(member))).length : 0;
  const changed = members.filter((member) => accountOf(member)?.changedSince).length;
  const ticked = members.filter(chosen).length;
  const several = (count: number) => count > 1 ? ` (${count})` : "";
  return <section className="desk-card pay-act" aria-labelledby={"pay-" + booking.id} data-open={unfolded || undefined}>
    <h2>
      <button type="button" className="pay-act-head" aria-expanded={unfolded} aria-controls={unfolded ? "pay-list-" + booking.id : undefined}
        onClick={() => { if (unfolded) close(members); setUnfolded(!unfolded); }}>
        <span className="row-what"><strong id={"pay-" + booking.id}>{booking.act}</strong><small>{played}{!late && `, pay by ${due}`}</small></span>
        <b>{kr(members.reduce((sum, member) => sum + member.amount, 0))} kr.</b>{chevron("down")}
        <span className="pay-marks">
          {late && <RowStatus kind="problem">Overdue, was due {due}</RowStatus>}
          {/* Open, each musician's own row says this. */}
          {!unfolded && <>
            {lacking > 0 && <RowStatus kind="problem">Bank details missing{several(lacking)}</RowStatus>}
            {changed > 0 && <RowStatus kind="problem">New bank account{several(changed)}</RowStatus>}
            {ticked > 0 && <RowStatus kind="you">{ticked} of {members.length} ticked</RowStatus>}
          </>}
        </span>
      </button>
    </h2>
    {error && <p className="error" role="alert">{error}</p>}
    <RowFold open={unfolded}><ul id={"pay-list-" + booking.id}>
      {members.map((member) => {
        const account = accountOf(member), details = full[member.id];
        const isOpen = open.includes(member.id), lacks = accounts && !hasDetails(member, account), more = isOpen ? facts(member) : undefined;
        const mark = (label: string) => ({ label, done: copied[member.id]?.includes(label), onCopied: () => setCopied(member.id, label) });
        return <li key={member.id} data-open={isOpen || undefined}>
          <div className="pay-row" data-on={chosen(member) || undefined}>
            <label><input type="checkbox" aria-label={member.name + ", paid"} checked={chosen(member)} onChange={() => onToggle(member)} /></label>
            <button type="button" aria-expanded={isOpen} onClick={() => isOpen ? close([member]) : void show(member)}>
              <span>{member.name}</span><b>{kr(member.amount)} kr.</b>{chevron("down")}
            </button>
          </div>
          {lacks && <MissingBank name={member.name} request={account?.request}
            onSend={member.paymentType === "Mobilepay" ? undefined : async () => {
              await request({ action: "requestBank", id: booking.id, data: { memberId: member.id } });
              await load();
            }} />}
          {account?.changedSince && <div className="pay-missing"><RowStatus kind="problem">New bank account</RowStatus></div>}
          <RowFold open={isOpen}>{more && <div className="pay-more" role="group" aria-label={"Payment details for " + member.name}>
            {/* The lines are there from the start, so only the numbers appear when they have been fetched and nothing moves. */}
            {account?.changedSince && <p className="pay-check">Changed since {fullDay.format(noon(account.changedSince))}. Call to check it before you pay.</p>}
            {!lacks && member.paymentType !== "Cash" && <div className="pay-info">
              <h3>Payment info</h3>
              {!details && <span className="sr-only" role="status">Getting the bank details…</span>}
              <div className="pay-details">
                <Copy {...mark("Name")} value={account?.name ?? member.name} />
                <Copy {...mark("Amount")} value={(member.amount / 100).toFixed(2).replace(".", ",")} shown={kr(member.amount) + " kr."} />
                {member.paymentType === "Mobilepay" ? <Copy {...mark("MobilePay")} value={details?.mobilePayNumber} waiting={!details} />
                  : (details ?? account)?.iban ? <Copy {...mark("IBAN")} value={details?.iban} waiting={!details} />
                  : <><Copy {...mark("Reg. no.")} value={details?.registration} waiting={!details} /><Copy {...mark("Account")} value={details?.account} waiting={!details} /></>}
                {account?.cvr && <Copy {...mark("CVR")} value={account.cvr} />}
              </div>
            </div>}
            <div className="pay-info">
              <h3>General info</h3>
              <ul className="fact-rows" aria-label={"About " + member.name}>
                {member.signed && member.contractId && onViewContract
                  ? <FactRow label="Contract" value={member.signatureStatus} says="View contract" onClick={() => onViewContract(member.contractId!)} />
                  : <FactRow label="Contract" value={member.signatureStatus} />}
                <FactRow label="Booking" value={booking.act} says="Open booking" href={bookingDestination(booking.id)} />
                <FactRow label="Paid before" value={more.before} />
                {more.email && <FactRow label="Email" value={more.email} href={"mailto:" + more.email} />}
                {more.phone && <FactRow label="Phone" value={more.phone} href={"tel:" + more.phone.replace(/\s/g, "")} />}
              </ul>
            </div>
          </div>}</RowFold>
        </li>;
      })}
    </ul></RowFold>
  </section>;
}

/** A fee that cannot be paid yet because the account is unknown. The button emails the musician a private link where they add it. */
function MissingBank({ name, request: last, onSend }: { name: string; request?: Account["request"]; onSend?: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const when = last && new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Europe/Copenhagen" }).format(new Date(last.at));
  const waiting = last?.status === "sent" || last?.status === "pending";
  const problem = error || (last && !waiting ? last.error || "The email may not have arrived." : "");
  return <div className="pay-missing" role="group" aria-label={"Bank details for " + name}>
    <RowStatus kind={waiting ? "wait" : "problem"}>{last?.status === "sent" ? `Link sent ${when}` : last?.status === "pending" ? "Link on its way" : "Bank details missing"}</RowStatus>
    {onSend && <button type="button" className="desk-soft" disabled={busy} aria-label={`${last ? "Send again" : "Send link"}: ${name}`} onClick={async () => {
      setBusy(true); setError("");
      try { await onSend(); } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
    }}>{busy ? "Sending…" : last ? "Send again" : "Send link"}</button>}
    {problem && <p role="alert">{problem}</p>}
  </div>;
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

/** One value to put into the bank. Pressing it copies it, and it stays marked. While the value is being fetched its box is already in place. */
function Copy({ label, value, shown = value, done, waiting, onCopied }: { label: string; value?: string; shown?: string; done?: boolean; waiting?: boolean; onCopied: () => void }) {
  const [said, setSaid] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!value && !waiting) return null;
  return <button type="button" data-done={done || undefined} aria-disabled={!value || undefined} aria-label={`Copy ${label.toLowerCase()}: ${value ? shown : "being fetched"}${done ? ", copied" : ""}`} onClick={async () => {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); setSaid(done ? "Copied again" : "Copied"); onCopied(); } catch { setSaid("Not copied"); }
    clearTimeout(timer.current); timer.current = setTimeout(() => setSaid(""), 1600);
  }}><small>{label}</small>{value ? <b>{shown}</b> : <b className="pay-waiting" aria-hidden="true" />}<i role="status">{said}</i>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{done
      ? <path d="m5 12 5 5 9-10" /> : <><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15a2 2 0 0 1-1-1.7V6a2 2 0 0 1 2-2h7.3A2 2 0 0 1 15 5" /></>}</svg></button>;
}
