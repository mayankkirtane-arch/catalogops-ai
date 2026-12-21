"use client";

import { Icon } from "../ui/brand";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { encodeCsv } from "../audit";
import { readCsvFile } from "../catalog";
import type { compareSnapshots, Outcome } from "../comparison";
import { baselineSample, revisionSample } from "../comparison-sample";
import { downloadCsv } from "../download";
import SaveReport from "../save-report";
import CloudSave from "../workspace/cloud-save";
import type { ReportDraft } from "../client-storage";

type Result = ReturnType<typeof compareSnapshots>;
type Side = "baseline" | "revision";
type Input = { name: string; read: () => Promise<string> };
const labels = {
  introduced: "New findings", cleared: "Cleared findings", remaining: "Still open",
  added: "Added offers", removed: "Removed offers", unmatched: "Unmatched rows",
} satisfies Record<Outcome, string>;

export default function ComparisonWorkspace({ cloudEnabled }: { cloudEnabled: boolean }) {
  const [files, setFiles] = useState<Partial<Record<Side, Input>>>({});
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Outcome | "all">("all");
  const [page, setPage] = useState(1);
  const current = useRef<Worker | null>(null);
  const run = useRef(0);
  useEffect(() => () => { run.current++; current.current?.terminate(); }, []);

  function choose(side: Side, event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setFiles((previous) => ({ ...previous, [side]: { name: file.name, read: () => readCsvFile(file) } }));
    setResult(undefined);
    setError("");
  }

  async function compare(pair: Partial<Record<Side, Input>>) {
    if (!pair.baseline || !pair.revision) return;
    const id = ++run.current;
    current.current?.terminate();
    setResult(undefined);
    setError("");
    setPage(1);
    setFilter("all");
    setBusy(true);
    try {
      const [baseline, revision] = await Promise.all([pair.baseline.read(), pair.revision.read()]);
      if (id !== run.current) return;
      const worker = new Worker(new URL("../comparison.worker.ts", import.meta.url));
      current.current = worker;
      const finish = (payload: { result?: Result; error?: string }) => {
        worker.terminate();
        if (id !== run.current) return;
        current.current = null;
        setResult(payload.result);
        setError(payload.error ?? "");
        setBusy(false);
      };
      worker.onmessage = ({ data }) => finish(data);
      worker.onerror = () => finish({ error: "The comparison could not run in this browser." });
      worker.postMessage({ baseline, revision });
    } catch (failure) {
      if (id !== run.current) return;
      setError(failure instanceof Error ? failure.message : "Could not read both files.");
      setBusy(false);
    }
  }

  function chooseSamples() {
    const sample = {
      baseline: { name: "sample-baseline.csv", read: async () => baselineSample },
      revision: { name: "sample-revised.csv", read: async () => revisionSample },
    };
    setFiles(sample);
    void compare(sample);
  }

  function reviewCsv(review: Result, client = "") {
    const prefix = [client, files.baseline?.name ?? "", files.revision?.name ?? "", review.matched, review.revisedErrors];
    const rows = review.evidence.map((item) => [
        ...prefix, labels[item.outcome], item.offer,
        item.beforeRow ?? "", item.afterRow ?? "", (item.after ?? item.before)?.field ?? "",
        item.beforeValue ?? "", item.afterValue ?? "", item.note ?? (item.after ?? item.before)?.message ?? "",
    ]);
    if (!rows.length) rows.push([...prefix, "No findings to compare", "", "", "", "", "", "", ""]);
    return encodeCsv([
      ["Client or store", "Baseline file", "Revised file", "Matched offers", "Revised errors", "Outcome", "Offer",
        "Baseline row", "Revised row", "Check", "Baseline value", "Revised value", "Evidence"],
      ...rows,
    ]);
  }

  function buildReport(review: Result, client: { name: string }): ReportDraft {
    return {
      kind: "revision", source: [files.baseline?.name, files.revision?.name].join(" → "),
      metrics: [
        { label: "Matched", value: review.matched },
        { label: "Cleared", value: review.counts.cleared },
        { label: "New findings", value: review.counts.introduced },
      ],
      csv: reviewCsv(review, client.name),
    };
  }

  const matches = result?.evidence.filter((item) => filter === "all" || item.outcome === filter) ?? [];
  const limit = 30;
  const pages = Math.ceil(matches.length / limit);
  return <>
    <section className="workspace-card comparison-upload">
      <div className="audit-heading"><h2>Choose two versions of the same feed</h2>
        <button type="button" className="outline-button" disabled={busy} onClick={chooseSamples}>Try sample comparison</button></div>
      <div className="compare-files">
        {(["baseline", "revision"] as const).map((side) => <div className="compare-file" key={side}>
          <span className="upload-symbol"><Icon name="report" size={24}/></span><label htmlFor={`compare-${side}`}>{side === "baseline" ? "Baseline CSV" : "Revised CSV"}</label>
          <p>{side === "baseline" ? "The feed before your changes." : "The new export you want to review."}</p>
          <input id={`compare-${side}`} type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => choose(side, event)} />
          <span className="selected-file" data-selected={Boolean(files[side])}>{files[side]?.name ?? "No file selected"}</span>
        </div>)}
      </div>
      <div className="actions compare-actions"><button type="button" disabled={!files.baseline || !files.revision || busy}
        onClick={() => void compare(files)}>{busy ? "Checking both versions…" : "Compare feeds"}</button><span className="muted">Up to 20,000 data rows per CSV</span></div>
      {busy && <p role="status">Running validation and matching offers.</p>}
      {error && <p role="alert">{error}</p>}
    </section>
    {result && <section className="workspace-card tool-results">
      <div className="audit-heading"><div><h2>Revision review</h2><p>{result.matched.toLocaleString()} offers matched across both files.</p></div>
        <button type="button" onClick={() => downloadCsv("catalogops-revision-review.csv", reviewCsv(result))}>Export review CSV</button></div>
      <p className={`review-notice ${result.revisedErrors || result.counts.unmatched || result.counts.removed ? "review-attention" : ""}`} role="status">
        {result.revisedErrors ? `Review required. The revised feed has ${result.revisedErrors} validation errors, including ${result.revisionErrors} new errors on matched offers and ${result.newOfferErrors} errors on added offers.`
          : "The revised feed has no errors from these CSV checks."}
        {(result.counts.unmatched > 0 || result.counts.removed > 0) && " Review unmatched rows and removed offers separately."}
      </p>
      <dl className="audit-metrics comparison-metrics">{Object.entries(labels).map(([key, label]) =>
        <div key={key}><dt>{label}</dt><dd>{result.counts[key as Outcome].toLocaleString()}</dd></div>)}</dl>
      <SaveReport build={(client) => buildReport(result, client)} />
      {cloudEnabled && <CloudSave build={(client) => buildReport(result, client)} />}
      <p className="muted">Only uniquely matched offers can count as cleared. Live Merchant Center status requires a separate check.</p>
      <label className="compare-filter">Show
        <select value={filter} onChange={(event) => { setFilter(event.target.value as Outcome | "all"); setPage(1); }}>
          <option value="all">All evidence</option>
          {Object.entries(labels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </label>
      {matches.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Revision evidence">
        <table><caption>{matches.length.toLocaleString()} evidence rows</caption>
          <thead><tr><th>Outcome</th><th>Offer</th><th>Baseline</th><th>Revised</th><th>Evidence</th></tr></thead>
          <tbody>{matches.slice((page - 1) * limit, page * limit).map((item, index) => <tr key={index}>
            <td><span className={`outcome outcome-${item.outcome}`}>{labels[item.outcome]}</span></td>
            <td>{item.offer}</td><td>{item.beforeRow ? `Row ${item.beforeRow}` : "—"}{item.beforeValue !== undefined && <small>{item.beforeValue || "Blank"}</small>}</td>
            <td>{item.afterRow ? `Row ${item.afterRow}` : "—"}{item.afterValue !== undefined && <small>{item.afterValue || "Blank"}</small>}</td>
            <td>{(item.after ?? item.before)?.field && <strong>{(item.after ?? item.before)?.field}. </strong>}{item.note ?? (item.after ?? item.before)?.message}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>No evidence matches this view.</p>}
      {pages > 1 && <nav className="actions audit-pages" aria-label="Evidence pages">
        <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {pages}</span>
        <button type="button" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
      </nav>}
    </section>}
  </>;
}
