"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { ClientProject, ReportDraft } from "../client-storage";

type Target = { id: string; agency_id: string; name: string; agency: string };

export default function CloudSave({ build }: { build: (client: Pick<ClientProject, "name">) => ReportDraft }) {
  const [targets, setTargets] = useState<Target[]>();
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ client: string; agency: string }>();
  const attempts = useRef(new Map<string, string>());

  async function loadTargets() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/workspace/api/reports", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const projects: Target[] = data.clients;
      setTargets(projects);
      const project = new URLSearchParams(window.location.search).get("cloudClient");
      if (projects.some(({ id }) => id === project)) setSelected(project ?? "");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not load agency projects.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const target = targets?.find(({ id }) => id === selected);
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      const id = attempts.current.get(target.id) ?? crypto.randomUUID();
      attempts.current.set(target.id, id);
      const draft = build(target);
      const response = await fetch("/workspace/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, id, clientId: target.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSaved({ client: target.id, agency: data.agencyId });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save the shared report.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="save-panel">
    {!targets && <button type="button" className="outline-button" onClick={loadTargets} disabled={busy}>Save to shared workspace</button>}
    {targets?.length === 0 && <p>Create a client in your <Link href="/workspace">shared agency workspace</Link>.</p>}
    {!!targets?.length && <>
      <div className="actions">
        <label>Shared client project<select value={selected} disabled={busy} onChange={(event) => setSelected(event.target.value)}>
          <option value="">Choose a shared client</option>
          {targets.map((target) => <option key={target.id} value={target.id}>{target.agency} / {target.name}</option>)}
        </select></label>
        <button type="button" disabled={!selected || busy || saved?.client === selected} onClick={save}>{busy ? "Saving…" : "Save shared report"}</button>
      </div>
      <p className="muted">This shares the findings CSV with agency members. The original uploaded file stays in your browser.</p>
    </>}
    {error && <p role="alert">{error} <Link href="/workspace">Open shared workspace</Link></p>}
    {saved && <p role="status">Saved. <Link href={`/workspace?agency=${saved.agency}&client=${saved.client}`}>Open shared report history</Link></p>}
  </div>;
}
