"use client";

import { useActionState } from "react";
import { signInControl, signOutControl } from "./actions";
import styles from "./control.module.css";

const codeErrors: Record<string, string> = {
  email: "Enter your email address.",
  expired: "Request a new sign-in code below.",
  invalid: "The code is incorrect or expired. Try again or request a new code.",
  slow: "Please wait a minute before trying again.",
  unavailable: "Email sign-in is temporarily unavailable. Try again shortly.",
};

export function ControlSignIn({ codeStep, error }: { codeStep: boolean; error?: string }) {
  const message = error && Object.hasOwn(codeErrors, error) ? codeErrors[error] : null;
  if (codeStep) return <>
    <p>Check your inbox for the six-digit sign-in code.</p>
    {message && <p role="alert">{message}</p>}
    <form className={styles.signIn} method="post" action="/control/sign-in">
      <input type="hidden" name="intent" value="verify" />
      <label>Sign-in code <input name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
      <button className={styles.primary}>Sign in</button>
    </form>
    <form className={styles.signIn} method="post" action="/control/sign-in">
      <input type="hidden" name="intent" value="resend" />
      <button>Send a new code</button>
      <a href="/control">Use a different email</a>
    </form>
  </>;
  return <>
    <form className={styles.signIn} method="post" action="/control/sign-in">
      {message && <p role="alert">{message}</p>}
      <input type="hidden" name="intent" value="send" />
      <label>Email <input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
      <button className={styles.primary}>Email me a sign-in code</button>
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
