import type { Finding } from "./validation";

export function AuditMetrics({ products, variants, errors, warnings, affectedRows }: {
  products: number;
  variants: number;
  errors: number;
  warnings: number;
  affectedRows: number;
}) {
  return (
    <dl className="audit-metrics">
      {[
        ["Products", products], ["Variants", variants], ["Errors", errors],
        ["Warnings", warnings], ["Affected rows", affectedRows],
      ].map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value.toLocaleString()}</dd></div>
      ))}
    </dl>
  );
}

export function FindingTable({ findings, caption }: { findings: Finding[]; caption: string }) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Feed findings">
      <table>
        <caption>{caption}</caption>
        <thead><tr><th>CSV row</th><th>Severity</th><th>Field</th><th>Value in feed</th><th>Finding</th></tr></thead>
        <tbody>
          {findings.map((finding) => (
            <tr key={`${finding.row}-${finding.code}`}>
              <td>{finding.row}</td><td>{finding.severity === "error" ? "Error" : "Warning"}</td>
              <td>{finding.field}</td><td>{finding.value || "Blank"}</td>
              <td>{finding.message}{finding.relatedRow !== undefined && ` See CSV row ${finding.relatedRow}.`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
