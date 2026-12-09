"use client";

import { useActionState, type ReactNode } from "react";
import { sendCode, verifyCode } from "./actions";

type Feedback = { message: string; error?: boolean; email?: string; code?: string };
const initial: Feedback = { message: "" };

export function WorkspaceForm({ action, label, children }: {
  action: (state: Feedback, form: FormData) => Promise<Feedback>;
  label: string;
  children: ReactNode;
}) {
  const [result, submit, pending] = useActionState(action, initial);
  return <form className="cloud-form" action={submit}>
    {children}
    <button type="submit" disabled={pending}>{pending ? "Working…" : label}</button>
    {result.message && <p role={result.error ? "alert" : "status"}>{result.message}</p>}
    {result.code && <label>Invitation code <input readOnly value={result.code} onFocus={(event) => event.target.select()} /></label>}
  </form>;
}

export function SignInForm() {
  const [result, submit, pending] = useActionState(sendCode, initial);
  return <>
    <form className="cloud-form" action={submit}>
      <label>Work email<input type="email" name="email" required maxLength={254} defaultValue={result.email ?? ""} autoComplete="email" /></label>
      <button type="submit" disabled={pending}>{pending ? "Sending…" : "Send sign-in code"}</button>
      {result.message && <p role={result.error ? "alert" : "status"}>{result.message}</p>}
    </form>
    {result.email && <WorkspaceForm key={result.email} action={verifyCode} label="Verify and sign in">
      <input type="hidden" name="email" value={result.email} />
      <label>Email code<input name="token" required inputMode="numeric" autoComplete="one-time-code" maxLength={10} /></label>
    </WorkspaceForm>}
  </>;
}
