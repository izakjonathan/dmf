"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { money } from "@/lib/model";
import { request, type Account, type View } from "./BookingParts";
import type { SensitiveDetails } from "./RevealSensitive";

type Member = View["members"][number];
const kr = (minor: number) => money(minor).replace(/\s*kr\.$/u, "");
const hasDetails = (member: Member, account?: Account) => member.paymentType === "Cash" ||
  Boolean(account && (member.paymentType === "Mobilepay" ? account.mobilePayNumber : account.iban || account.registration && account.account));

/**
 * One act on Payments: who to pay, where the money goes, and a tick for each fee that has been paid.
 * The page only knows whether details exist. The numbers load when someone asks, which is logged, and are gone when the page is left.
 */
export function PayAct({ booking, members, chosen, onToggle, onMissing, children }: {
  booking: View;
  members: Member[];
  chosen: (member: Member) => boolean;
  onToggle: (member: Member) => void;
  /** Told who has no bank details on file, once that is known. */
  onMissing: (members: Member[]) => void;
  /** The act, the night and the date to pay by. */
  children: ReactNode;
}) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [full, setFull] = useState<Record<string, SensitiveDetails>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef({ members, onMissing });
  latest.current = { members, onMissing };
  const ids = members.map(({ id }) => id).join(":");

  async function load() {
    const found: Account[] = (await request(undefined, "?accounts=" + encodeURIComponent(booking.id))).accounts;
    setAccounts(found);
    latest.current.onMissing(latest.current.members.filter((member) => !hasDetails(member, found.find((account) => account.memberId === member.id))));
    return found;
  }
  useEffect(() => {
    setFull(undefined);
    // Not being able to look this up is only worth a message when someone asks for the details.
    load().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id, ids]);

  async function show() {
    setBusy(true); setError("");
    try {
      const found = accounts ?? await load();
      const shown = members.filter((member) => member.paymentType !== "Cash" && hasDetails(member, found.find((account) => account.memberId === member.id)));
      setFull(Object.fromEntries(await Promise.all(shown.map(async (member) => {
        const response = await fetch("/api/sensitive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId: booking.id, memberId: member.id }) });
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        if (!Object.values(result.details ?? {}).some(Boolean)) throw Error("Could not get the payment details. Reload the page and try again.");
        return [member.id, result.details as SensitiveDetails] as const;
      }))));
    } catch (cause) { setAccounts(undefined); setError((cause as Error).message || "Could not get the payment details. Reload the page and try again."); } finally { setBusy(false); }
  }

  const known = (member: Member) => accounts?.find((account) => account.memberId === member.id);
  const payable = !accounts || members.some((member) => hasDetails(member, known(member)));

  return <section className="desk-card pay-act" aria-labelledby={"pay-" + booking.id}>
    <header>
      {children}
      {payable && <button type="button" className="desk-soft pay-show" aria-expanded={Boolean(full)} disabled={busy}
        onClick={() => full ? setFull(undefined) : void show()}>{busy ? "Loading…" : full ? "Hide payment details" : "Show payment details"}</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </header>
    <ul>
      {members.map((member) => {
        const account = known(member), details = full?.[member.id];
        return <li key={member.id}>
          <label className="pay-pick" data-on={chosen(member) || undefined}>
            <input type="checkbox" checked={chosen(member)} onChange={() => onToggle(member)} />
            <span>{member.name}</span><b>{kr(member.amount)} kr.</b>
          </label>
          {accounts && !hasDetails(member, account) && <p className="pay-missing">Bank details are missing. {(account?.email || member.email)
            ? <>Ask <a href={"mailto:" + (account?.email || member.email)}>{account?.email || member.email}</a> before you pay.</> : "Ask the musician before you pay."}</p>}
          {details && <div className="pay-details" role="group" aria-label={"Payment details for " + member.name}>
            <Copy label="Name" value={account?.name ?? member.name} />
            {account?.cvr && <Copy label="CVR" value={account.cvr} />}
            {member.paymentType === "Mobilepay" ? <Copy label="MobilePay" value={details.mobilePayNumber} />
              : details.iban ? <Copy label="IBAN" value={details.iban} />
              : <><Copy label="Reg. no." value={details.registration} /><Copy label="Account" value={details.account} /></>}
            <Copy label="Amount" value={(member.amount / 100).toFixed(2).replace(".", ",")} shown={kr(member.amount) + " kr."} />
          </div>}
        </li>;
      })}
    </ul>
  </section>;
}

/** One value to put into the bank. Pressing it copies it. */
function Copy({ label, value, shown = value }: { label: string; value?: string; shown?: string }) {
  const [said, setSaid] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!value) return null;
  return <button type="button" aria-label={`Copy ${label.toLowerCase()}: ${shown}`} onClick={async () => {
    try { await navigator.clipboard.writeText(value); setSaid("Copied"); } catch { setSaid("Not copied"); }
    clearTimeout(timer.current); timer.current = setTimeout(() => setSaid(""), 1600);
  }}><small>{label}<i role="status">{said || "Copy"}</i></small><b>{shown}</b></button>;
}
