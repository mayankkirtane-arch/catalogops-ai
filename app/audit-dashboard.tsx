"use client";

import { useMemo, useState } from "react";
import { auditCsv, guidance, parsePriority, summarizeFindings, type Audit, type CheckCode } from "./audit";
import { AuditMetrics, FindingTable } from "./audit-summary";
import { downloadCsv } from "./download";
import SaveReport from "./save-report";
import CloudSave from "./workspace/cloud-save";
import type { ReportDraft } from "./client-storage";

const pageSize = 20;

export default function AuditDashboard({ audit, aiEnabled, allowSave, cloudEnabled }: {
  audit: Audit; aiEnabled: boolean; allowSave?: boolean; cloudEnabled?: boolean;
}) {
  const [severity, setSeverity] = useState("all");
  const [check, setCheck] = useState("all");
  const [page, setPage] = useState(1);
  const [ai, setAi] = useState<{ message: string; codes?: CheckCode[]; busy?: boolean }>();
  const summary = useMemo(() => summarizeFindings(audit.findings), [audit.findings]);
  const filtered = useMemo(() => audit.findings.filter((finding) =>
    (severity === "all" || finding.severity === severity) && (check === "all" || finding.code === check),
  ), [audit.findings, severity, check]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const start = (page - 1) * pageSize;
  const visible = filtered.slice(start, start + pageSize);
  const priorities = ai?.codes
    ? ai.codes.flatMap((code) => summary.groups.filter((group) => group.code === code))
    : summary.groups.slice(0, 3);

  function downloadAudit() {
    downloadCsv("catalogops-audit.csv", auditCsv(audit));
  }

  function buildReport(client: { name: string }): ReportDraft {
    return {
      kind: "audit", source: audit.source,
      metrics: [
        { label: "Variants", value: audit.variants },
        { label: "Errors", value: summary.errors },
        { label: "Warnings", value: summary.warnings },
      ],
      csv: auditCsv({ ...audit, client: client.name }),
    };
  }

  async function requestPriorities() {
    setAi({ busy: true, message: "Reviewing the finding counts…" });
    try {
      const response = await fetch("/api/audit-priorities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groups: summary.groups }),
        signal: AbortSignal.timeout(15000),
      });
      const payload = await response.json();
      const codes = response.ok
        ? parsePriority(payload.codes, summary.groups.map(({ code }) => code))
        : null;
      setAi(codes
        ? { codes, message: "AI review order is ready." }
        : { message: "AI review is unavailable. The suggested checks below are based on severity and count." });
    } catch {
      setAi({ message: "AI review is unavailable. The suggested checks below are based on severity and count." });
    }
  }

  return (
    <section aria-labelledby="validation-heading">
      <div className="audit-heading">
        <div>
          <h2 id="validation-heading">Feed audit</h2>
          <p className="filename">{audit.client ? `${audit.client} · ` : ""}{audit.source} · {audit.profile === "shopify" ? "Shopify export" : "Google Shopping feed"}</p>
        </div>
        <button type="button" onClick={downloadAudit}>Download audit CSV</button>
      </div>
      <AuditMetrics products={audit.products} variants={audit.variants} {...summary} />
      {allowSave && <SaveReport build={buildReport} />}
      {cloudEnabled && <CloudSave build={buildReport} />}
      <p>These checks use the uploaded CSV. Live listing status and landing pages were not checked.</p>
      {audit.findings.length ? (
        <>
          <div className="audit-priorities">
            <h3>Suggested review order</h3>
            <ol>
              {priorities.map(({ code, errors, warnings }) => (
                <li key={code}>
                  <strong>{guidance[code][0]}</strong> · {errors + warnings} {errors + warnings === 1 ? "finding" : "findings"}
                  <p>{guidance[code][1]}</p>
                </li>
              ))}
            </ol>
            {aiEnabled && <>
              <button type="button" onClick={requestPriorities} disabled={ai?.busy}>Ask AI to prioritize</button>
              <p className="muted">This sends check codes and counts to the configured AI provider.</p>
            </>}
            {ai && <p role="status">{ai.message}</p>}
          </div>
          <div className="audit-filters">
            <label>Severity
              <select value={severity} onChange={(event) => { setSeverity(event.target.value); setPage(1); }}>
                <option value="all">All severities</option><option value="error">Errors</option><option value="warning">Warnings</option>
              </select>
            </label>
            <label>Check
              <select value={check} onChange={(event) => { setCheck(event.target.value); setPage(1); }}>
                <option value="all">All checks</option>
                {summary.groups.map(({ code }) => <option key={code} value={code}>{guidance[code][0]}</option>)}
              </select>
            </label>
          </div>
          {visible.length ? <FindingTable findings={visible} caption={`Findings ${start + 1}–${start + visible.length} of ${filtered.length}`} />
            : <p role="status">No findings match these filters.</p>}
          {pages > 1 && (
            <nav className="actions audit-pages" aria-label="Finding pages">
              <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span role="status">Page {page} of {pages}</span>
              <button type="button" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
            </nav>
          )}
        </>
      ) : <p role="status">{audit.variants ? "No issues found by these checks." : "There are no product or variant rows to check."}</p>}
    </section>
  );
}
