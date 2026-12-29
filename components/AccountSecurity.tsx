"use client";

import { useEffect, useState, type FormEvent } from "react";
import { fields, request } from "./ControlForms";

type Account = { demo?: boolean; sampleData?: boolean; email?: string; backup: { at: string | null; copies: number; unavailable?: boolean } | null };
const moment = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Copenhagen" });

function backupText(backup: Account["backup"]) {
  if (!backup) return "Backups are not set up here.";
  if (backup.unavailable) return "Could not check the backups just now.";
  if (!backup.at) return "The first backup is saved tomorrow morning.";
  return `Last saved ${moment.format(new Date(backup.at))}. ${backup.copies} ${backup.copies === 1 ? "copy" : "copies"} kept.`;
}

/** The shared admin login: change its password, end other sessions, and see that the daily backup runs. */
export function AccountSecurity() {
  const [account, setAccount] = useState<Account>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    request("/api/account").then((value: Account) => { if (active) setAccount(value); })
      .catch((issue: Error) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "signOutOthers" ? "signOutOthers" : "password";
    const { current, next, repeat } = fields(event) as Record<string, string>;
    setError("");
    setMessage("");
    if (!current) return setError("Enter your current password.");
    if (action === "password" && next.length < 12) return setError("Use at least 12 characters for the new password.");
    if (action === "password" && next !== repeat) return setError("The two new passwords are not the same.");
    setBusy(action);
    try {
      const result = await request("/api/account", action === "password" ? { action, current, next } : { action, current });
      form.reset();
      setMessage(result.message);
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function replaceWithSample(event: FormEvent<HTMLFormElement>) {
    const { password } = fields(event) as Record<string, string>;
    setError("");
    setMessage("");
    if (!password) return setError("Enter your current password.");
    setBusy("sampleData");
    try {
      await request("/api/account", { action: "sampleData", current: password });
      location.assign("/");
    } catch (issue) {
      setError((issue as Error).message);
      setBusy("");
    }
  }

  return (
    <div className="account-security">
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="banner" role="status">{message}</p>}
      <form onSubmit={submit} noValidate>
        {/* Lets a password manager update the right login. */}
        <input type="email" name="username" autoComplete="username" value={account?.email ?? ""} readOnly hidden />
        <label>Current password<input type="password" name="current" autoComplete="current-password" /></label>
        <label>New password<input type="password" name="next" autoComplete="new-password" aria-describedby="new-password-hint" /></label>
        <p className="field-hint" id="new-password-hint">At least 12 characters. Everyone who uses Stagebook needs the new one.</p>
        <label>New password again<input type="password" name="repeat" autoComplete="new-password" /></label>
        <button type="submit" value="password" className="action-primary" disabled={Boolean(busy) || account?.demo}>{busy === "password" ? "Changing…" : "Change password"}</button>
        <button type="submit" value="signOutOthers" className="action-secondary" disabled={Boolean(busy) || account?.demo}>{busy === "signOutOthers" ? "Signing out…" : "Only sign out other devices"}</button>
        <p className="field-hint">{account?.demo ? "This test workspace has no login." : "Use this if a phone is lost. Other devices are out within a minute."}</p>
      </form>
      <section aria-labelledby="account-backup"><h3 id="account-backup">Daily backup</h3><p>{account ? backupText(account.backup) : "Checking…"}</p></section>
      {account?.sampleData && <section aria-labelledby="account-sample">
        <h3 id="account-sample">Replace everything with sample data</h3>
        <p>Erases all bookings, musicians, contracts, payments and venue details, and puts in the made-up ones from the preview. A backup is saved first. Your login stays.</p>
        <form onSubmit={replaceWithSample} noValidate>
          <label>Current password<input type="password" name="password" autoComplete="current-password" /></label>
          <button type="submit" className="action-danger" disabled={Boolean(busy)}>{busy === "sampleData" ? "Replacing. This can take a minute…" : "Erase and use sample data"}</button>
        </form>
      </section>}
    </div>
  );
}
