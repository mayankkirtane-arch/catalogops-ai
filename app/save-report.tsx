"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { listClients, saveReport, type ClientProject, type ReportDraft } from "./client-storage";

export default function SaveReport({ build }: { build: (client: ClientProject) => ReportDraft }) {
  const [clients, setClients] = useState<ClientProject[]>();
  const [selected, setSelected] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void listClients().then((projects) => {
      if (!active) return;
      setClients(projects);
      const requested = new URLSearchParams(window.location.search).get("client");
      if (projects.some(({ id }) => id === requested)) setSelected(requested ?? "");
    }).catch(() => { if (active) setError("Browser storage is unavailable."); });
    return () => { active = false; };
  }, []);

  async function save() {
    const client = clients?.find(({ id }) => id === selected);
    if (!client) return;
    setBusy(true);
    setError("");
    try {
      await saveReport(client.id, build(client));
      setSaved(client.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the report.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="save-panel">
    {clients?.length ? <div className="actions">
      <label>Save to client project
        <select value={selected} onChange={(event) => setSelected(event.target.value)} disabled={busy}>
          <option value="">Choose a client</option>
          {clients.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <button type="button" disabled={!selected || busy || saved === selected} onClick={save}>{busy ? "Saving…" : "Save report"}</button>
      {saved === selected && saved && <span role="status">Report saved. <Link href={`/clients?client=${encodeURIComponent(saved)}`}>Open client history</Link></span>}
    </div> : clients && <p><Link href="/clients">Create a client project</Link> to save reports on this browser.</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
