"use client";

import { useActionState, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";

type Feedback = { message: string; error?: boolean; code?: string };
const initial: Feedback = { message: "" };

export function WorkspaceForm({ action, label, children, readOnly = false, codeLabel = "Invitation code" }: {
  action: (state: Feedback, form: FormData) => Promise<Feedback>;
  label: string;
  children: ReactNode;
  readOnly?: boolean;
  codeLabel?: string;
}) {
  const [result, submit, pending] = useActionState(action, initial);
  if (readOnly) return <div>{children}</div>;
  return <form className="cloud-form" action={submit}>
    {children}
    <button type="submit" disabled={pending}>{pending ? "Working…" : label}</button>
    {result.message && <p role={result.error ? "alert" : "status"}>{result.message}</p>}
    {result.code && <label>{codeLabel} <input readOnly value={result.code} onFocus={(event) => event.target.select()} /></label>}
  </form>;
}

export function SignInForm({ mode = "signin", canEmail, canGoogle }: {
  mode?: "signin" | "signup"; canEmail: boolean; canGoogle: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [token, setToken] = useState("");
  const [pending, setPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [googleError, setGoogleError] = useState("");
  const [result, setResult] = useState<Feedback>(initial);

  async function continueWithGoogle() {
    setGooglePending(true);
    setGoogleError("");
    try {
      const response = await authPost("sign-in/social", {
        provider: "google",
        callbackURL: "/workspace",
        errorCallbackURL: mode === "signup" ? "/signup?google=error" : "/workspace?google=error",
        disableRedirect: true,
      });
      if (response.ok) {
        const payload: { url?: string } = await response.json();
        const destination = new URL(payload.url ?? "");
        if (destination.origin === "https://accounts.google.com" && !destination.username && !destination.password) {
          window.location.assign(destination.href);
          return;
        }
      }
    } catch {
      // Keep email and retry options available.
    }
    setGoogleError("Could not connect to Google. Try again.");
    setGooglePending(false);
  }

  async function sendCode(address: string) {
    setPending(true);
    setResult(initial);
    try {
      const response = await authPost("email-otp/send-verification-otp", { email: address, type: "sign-in" });
      if (response.ok) {
        setSentTo(address);
        setToken("");
        setResult({ message: "Check your inbox for a six-digit code." });
      } else {
        setResult({ error: true, message: response.status === 429
          ? "Too many requests. Wait a minute before requesting another code."
          : "Could not send a code. Try again shortly." });
      }
    } catch {
      setResult({ error: true, message: "Could not reach the sign-in service. Try again." });
    } finally {
      setPending(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setResult(initial);
    try {
      const response = await authPost("sign-in/email-otp", {
        email: sentTo, otp: token, ...(mode === "signup" ? { name: name.trim() } : {}),
      });
      if (response.ok) {
        router.replace("/workspace");
        router.refresh();
        return;
      }
      const error = await response.json().catch(() => null) as { code?: string } | null;
      if (error?.code === "SIGNUP_NAME_REQUIRED") {
        setSentTo("");
        setToken("");
        setResult({ error: true, message: "Create an account with your full name first." });
        setPending(false);
        return;
      }
      setResult({ error: true, message: "The code is invalid or expired. Check the code or request a new one." });
    } catch {
      setResult({ error: true, message: "Could not reach the sign-in service. Try again." });
    }
    setPending(false);
  }

  const emailForm = sentTo ? (
    <form className="cloud-form" onSubmit={verifyCode}>
      <p className="filename">Code sent to <strong>{sentTo}</strong>. It expires in five minutes.</p>
      <label>Email code<input name="token" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
        maxLength={6} value={token} onChange={(event) => setToken(event.target.value.replace(/\D/g, ""))} /></label>
      <button type="submit" disabled={pending || token.length !== 6}>{mode === "signup" ? "Verify and open workspace" : "Verify and sign in"}</button>
      <div className="actions">
        <button className="outline-button" type="button" disabled={pending} onClick={() => void sendCode(sentTo)}>Resend code</button>
        <button className="outline-button" type="button" disabled={pending} onClick={() => {
          setSentTo(""); setToken(""); setResult(initial);
        }}>Change email</button>
      </div>
      {result.message && <p role={result.error ? "alert" : "status"}>{result.message}</p>}
    </form>
  ) : (
    <form className="cloud-form" onSubmit={(event) => {
      event.preventDefault();
      if (canEmail && (mode !== "signup" || name.trim())) void sendCode(email.trim());
    }}>
      {mode === "signup" && <label>Full name<input name="name" required maxLength={100} value={name}
        onChange={(event) => setName(event.target.value)} autoComplete="name" /></label>}
      <label>Work email<input type="email" name="email" required maxLength={254} value={email}
        onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label>
      <button type="submit" disabled={!canEmail || pending || googlePending || (mode === "signup" && !name.trim())}>{pending ? "Sending…" : "Send email code"}</button>
      {!canEmail && <p role="status">Email verification is not available yet. You can continue with Google.</p>}
      {result.message && <p role={result.error ? "alert" : "status"}>{result.message}</p>}
    </form>
  );
  return <>
    {canGoogle && !sentTo && <div className="auth-provider">
      <button type="button" className="outline-button" disabled={pending || googlePending}
        onClick={() => void continueWithGoogle()}><span className="google-monogram" aria-hidden="true">G</span>{googlePending ? "Connecting to Google…" : "Continue with Google"}</button>
      {googleError && <p role="alert">{googleError}</p>}
    </div>}
    {canGoogle && !sentTo && <p className="auth-divider">Or continue with email</p>}
    {emailForm}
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
