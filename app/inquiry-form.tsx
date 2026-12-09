"use client";

import { useActionState, useEffect, useState } from "react";
import { submitInquiry } from "./inquiry";
import { recordEvent } from "./events";

export default function InquiryForm({ service }: { service: "store" | "agency" }) {
  const [state, action, pending] = useActionState<Awaited<ReturnType<typeof submitInquiry>>, FormData>(
    submitInquiry.bind(null, service), { status: "idle", message: "" },
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState("");

  useEffect(() => {
    if (state.status === "received") recordEvent("audit_inquiry_received", { service });
  }, [state.status, service]);

  if (state.status === "received") return <p role="status">{state.message}</p>;
  return <form className="inquiry-form" action={action}>
    <label>Name<input name="name" autoComplete="name" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
    <label>Reply email<input name="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
    <label>What is happening with the feed?<textarea name="details" required minLength={10} maxLength={1500} rows={5}
      value={details} onChange={(event) => setDetails(event.target.value)} /></label>
    <div hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    <p className="muted">We use your email and description to respond to this inquiry. Leave out credentials and private customer data.</p>
    {state.status === "error" && <p role="alert">{state.message}</p>}
    <button type="submit" disabled={pending}>{pending ? "Sending request…" : "Request an audit"}</button>
  </form>;
}
