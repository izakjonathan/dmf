"use client";

import { useActionState } from "react";
import { sendControlLink, signInControl, signOutControl } from "./actions";
import styles from "./control.module.css";

export function ControlSignIn({ expired = false }: { expired?: boolean }) {
  const [message, action, pending] = useActionState(sendControlLink, "");
  return <>
    <form className={styles.signIn} action={action}>
      {expired && !message && <p role="alert">That link could not be used. Request a new link and open it in this browser.</p>}
      <label>Email <input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
      <button className={styles.primary} disabled={pending}>{pending ? "Requesting…" : "Email me a sign-in link"}</button>
      {message && <p role="status">{message}</p>}
    </form>
    <details><summary>Sign in with a password</summary><PasswordSignIn /></details>
  </>;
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
