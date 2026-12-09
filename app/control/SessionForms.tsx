"use client";

import { useActionState } from "react";
import { confirmControlCode, sendControlCode, signInControl, signOutControl } from "./actions";
import styles from "./control.module.css";

export function ControlSignIn({ expired = false }: { expired?: boolean }) {
  const [request, requestCode, requesting] = useActionState(sendControlCode, { email: "", message: "" });
  return <>
    {!request.email && <form className={styles.signIn} action={requestCode}>
      {expired && !request.message && <p role="status">Use a sign-in code below.</p>}
      <label>Email <input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
      <button className={styles.primary} disabled={requesting}>{requesting ? "Requesting…" : "Email me a sign-in code"}</button>
      {request.message && <p role="alert">{request.message}</p>}
    </form>}
    {request.email && <>
      <p role="status">{request.message}</p>
      <ControlCodeForm email={request.email} />
      <form className={styles.signIn} action={requestCode}>
        <input type="hidden" name="email" value={request.email} />
        <button disabled={requesting}>{requesting ? "Requesting…" : "Send a new code"}</button>
        <a href="/control">Use a different email</a>
      </form>
    </>}
    <details><summary>Sign in with a password</summary><PasswordSignIn /></details>
  </>;
}

function ControlCodeForm({ email }: { email: string }) {
  const [message, action, pending] = useActionState(confirmControlCode, "");
  return <form className={styles.signIn} action={action}>
    <input type="hidden" name="email" value={email} />
    <label>Sign-in code <input name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
    <button className={styles.primary} disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    {message && <p role="alert">{message}</p>}
  </form>;
}

function PasswordSignIn() {
  const [message, action, pending] = useActionState(signInControl, "");
  return <form className={styles.signIn} action={action}>
    <label>Email <input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
    <label>Password <input name="password" type="password" autoComplete="current-password" maxLength={1024} required /></label>
    <button className={styles.primary} disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    {message && <p role="alert">{message}</p>}
  </form>;
}

export function ControlSignOut() {
  const [message, action, pending] = useActionState(signOutControl, "");
  return <form action={action}>
    <button disabled={pending}>{pending ? "Signing out…" : "Sign out"}</button>
    {message && <p role="alert">{message}</p>}
  </form>;
}
