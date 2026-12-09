"use client";

import { useActionState } from "react";
import { signInControl, signOutControl } from "./actions";
import styles from "./control.module.css";

export function ControlSignIn() {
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
