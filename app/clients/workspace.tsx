"use client";

import Link from "next/link";
import { Icon } from "../ui/brand";
import { useEffect, useState, type FormEvent } from "react";
import { createClient, deleteReport, getReportCsv, listClients, listReports, reportTypes, type ClientProject, type SavedReport } from "../client-storage";
import { downloadCsv } from "../download";

export default function ClientWorkspace() {
  const [clients, setClients] = useState<ClientProject[]>();
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [history, setHistory] = useState<{ clientId: string; reports: SavedReport[] }>();
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState("");
  const client = clients?.find(({ id }) => id === selected);
  const visible = history?.clientId === selected ? history?.reports : undefined;
  const filtered = visible?.filter(({ kind }) => filter === "all" || filter === kind);

  useEffect(() => {
    let active = true;
    void listClients().then((projects) => {
      if (!active) return;
      setClients(projects);
      const requested = new URLSearchParams(window.location.search).get("client");
      setSelected(projects.find(({ id }) => id === requested)?.id ?? projects[0]?.id ?? "");
    }).catch(() => { if (active) setError("Browser storage is unavailable."); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    void listReports(selected).then((reports) => {
      if (active) setHistory({ clientId: selected, reports });
    }).catch(() => { if (active) setError("Could not load report history."); });
    return () => { active = false; };
  }, [selected]);

  async function addProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const project = await createClient(name);
      setClients((previous) => [...(previous ?? []), project].sort((a, b) => a.name.localeCompare(b.name)));
      setSelected(project.id);
      setName("");
      setFilter("all");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not create the client project.");
    } finally {
      setBusy(false);
    }
  }

  async function download(report: SavedReport) {
    try {
      const csv = await getReportCsv(report.id);
      if (csv === undefined) throw new Error("Missing report download.");
      downloadCsv(`catalogops-${report.kind}-${new Date(report.savedAt).toISOString().slice(0, 10)}.csv`, csv);
    } catch {
      setError("Could not download this report.");
    }
  }

  async function remove(report: SavedReport) {
    if (!window.confirm("Remove this saved report from this browser?")) return;
    setRemoving(report.id);
    setError("");
    try {
      await deleteReport(report.id);
      setHistory((previous) => previous?.clientId === report.clientId
        ? { ...previous, reports: previous.reports.filter(({ id }) => id !== report.id) }
        : previous);
    } catch {
      setError("Could not remove this report.");
    } finally {
      setRemoving("");
    }
  }

  return <>
    {error && <p role="alert">{error}</p>}
    <div className="client-workspace local-projects">
      <section className="workspace-card">
        <div className="audit-heading"><h2>Clients</h2>{clients&&<span className="project-count">{clients.length}</span>}</div>
        <form className="client-form" onSubmit={addProject}>
          <label>Client or store name<input value={name} maxLength={100} required disabled={!clients || busy}
            onChange={(event) => setName(event.target.value)} /></label>
          <button type="submit" disabled={!clients || busy || !name.trim()}>{busy ? "Creating…" : "Create project"}</button>
        </form>
        {clients?.length ? <ul className="client-list">
          {clients.map(({ id, name }) => <li key={id}><button type="button" aria-pressed={selected === id}
            onClick={() => { setSelected(id); setFilter("all"); setError(""); }}><Icon name="folder" size={17}/><span>{name}</span></button></li>)}
        </ul> : clients && <p className="muted">No projects saved yet.</p>}
      </section>
      <section className="workspace-card">
        <h2>{client?.name ?? "Report history"}</h2>
        {client ? <>
          <div className="actions">
            <Link className="button-link" href={`/agencies?client=${encodeURIComponent(client.id)}`}>Run a feed audit</Link>
            <Link href={`/compare?client=${encodeURIComponent(client.id)}`}>Verify revisions</Link>
          </div>
          {visible?.length ? <div className="report-history">
            <label>Report type<select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All reports</option><option value="audit">Feed audits</option><option value="revision">Revision reviews</option>
            </select></label>
            {filtered?.length ? <ul>{filtered.map((report) => <li key={report.id}>
              <div><strong>{reportTypes[report.kind]}</strong><time dateTime={new Date(report.savedAt).toISOString()}>{new Date(report.savedAt).toLocaleString()}</time></div>
              <p className="filename">{report.source}</p>
              <dl>{report.metrics.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value.toLocaleString()}</dd></div>)}</dl>
              <div className="actions"><button type="button" className="outline-button" onClick={() => void download(report)}>Download CSV</button>
                <button type="button" className="outline-button" disabled={removing !== ""} aria-label={`Remove ${reportTypes[report.kind]}`} onClick={() => void remove(report)}>Remove</button></div>
            </li>)}</ul> : <p>No reports of this type.</p>}
          </div> : <p role="status">{visible ? "Run an audit or comparison and save the result to start this project’s history." : "Loading reports…"}</p>}
        </> : <div className="project-empty"><span className="upload-symbol"><Icon name="folder" size={27}/></span><h3>{clients?"Choose a client project":"Loading projects…"}</h3>{clients&&<p>Create a client using the form to start its report history.</p>}</div>}
      </section>
    </div>
  </>;
}
