"use client";

import { useActionState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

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
  const router = useRouter();
  async function sendCode(_: Feedback, form: FormData): Promise<Feedback> {
    const email = String(form.get("email") ?? "").trim();
    try {
      const response = await authPost("email-otp/send-verification-otp", { email, type: "sign-in" });
      if (response.ok) return { email, message: "Check your email for the sign-in code." };
    } catch {
      // The form stays available for retry.
    }
    return { error: true, message: "Could not send a sign-in code. Try again shortly." };
  }

  async function verifyCode(_: Feedback, form: FormData): Promise<Feedback> {
    try {
      const response = await authPost("sign-in/email-otp", { email: form.get("email"), otp: form.get("token") });
      if (response.ok) {
        router.refresh();
        return { message: "Signed in." };
      }
    } catch {
      // The form stays available for retry.
    }
    return { error: true, message: "The code is invalid or expired. Request a new code." };
  }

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

function authPost(path: string, data: Record<string, unknown>) {
  return fetch("/api/auth/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
}

export function SignOutButton() {
  const router = useRouter();
  async function signOut(): Promise<Feedback> {
    try {
      if ((await authPost("sign-out", {})).ok) {
        router.refresh();
        return { message: "Signed out." };
      }
    } catch {
      // Leave the sign-out action available for retry.
    }
    return { error: true, message: "Could not sign out. Try again." };
  }
  return <WorkspaceForm action={signOut} label="Sign out">{null}</WorkspaceForm>;
}
