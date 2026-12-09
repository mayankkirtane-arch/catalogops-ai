import assert from "node:assert/strict";
import test from "node:test";
import { auditCsv, parsePriority, summarizeFindings } from "../app/audit.ts";
import { importCatalog, parseFeed, suggestMapping } from "../app/catalog.ts";
import { validateCatalog } from "../app/validation.ts";
import { validationSampleCsv } from "../app/validation-sample.ts";

const feed = parseFeed(validationSampleCsv);
const catalog = importCatalog(feed, suggestMapping(feed.headers));
const findings = validateCatalog(catalog.variants, "google");
const audit = { source: "synthetic.csv", profile: "google", products: catalog.products, variants: catalog.variants.length, findings };

test("summary counts affected rows once and ranks errors before warnings", () => {
  const summary = summarizeFindings([...findings, { ...findings[0], code: "missing-price" }]);
  assert.equal(summary.affectedRows, 14);
  assert.equal(summary.errors, 13);
  assert.equal(summary.warnings, 2);
  assert.equal(summary.groups.at(-1).errors, 0);
});

test("export includes every finding and linked row", () => {
  const report = parseFeed(auditCsv(audit));
  assert.equal(report.records.length, 14);
  const duplicates = report.records.find(({ values }) => values[9] === "duplicate-id").values;
  assert.deepEqual(duplicates.slice(0, 12), [
    "synthetic.csv", "google", "121", "123", "12", "2", "14", "5", "error", "duplicate-id", "Offer ID", "DEMO-003",
  ]);
  assert.equal(duplicates[13], "4");
  const longReport = parseFeed(auditCsv({ ...audit, findings: Array(5).fill(findings).flat() }));
  assert.equal(longReport.records.length, 70);
});

test("export escapes quotes, newlines and spreadsheet formula prefixes", () => {
  const content = auditCsv({
    ...audit,
    source: '@SUM("example").csv',
    findings: [{ ...findings[0], value: ' \t=example("x", "y")\nnext line' }],
  });
  const row = parseFeed(content).records[0].values;
  assert.equal(row[0], "'@SUM(\"example\").csv");
  assert.equal(row[11], "' \t=example(\"x\", \"y\")\nnext line");
});

test("a clean feed still exports the summary and outcome", () => {
  const row = parseFeed(auditCsv({ ...audit, findings: [] })).records[0].values;
  assert.deepEqual(row.slice(4, 7), ["0", "0", "0"]);
  assert.equal(row[12], "No findings from the checks run.");
});

test("an agency export includes the client label with formula escaping", () => {
  const report = parseFeed(auditCsv({ ...audit, client: "=Client" }));
  assert.equal(report.headers.at(-1), "Client or store");
  assert(report.records.every(({ values }) => values.at(-1) === "'=Client"));
});

test("AI selections must be unique known checks present in the current audit", () => {
  const available = ["missing-price", "duplicate-id", "missing-title", "invalid-gtin"];
  const order = ["duplicate-id", "missing-title", "missing-price"];
  assert.deepEqual(parsePriority(order, available), order);
  assert.deepEqual(parsePriority(["missing-title"], ["missing-title"]), ["missing-title"]);
  assert.equal(parsePriority(["duplicate-id", "duplicate-id", "missing-price"], available), null);
  assert.equal(parsePriority(["duplicate-id", "missing-title", "missing-image"], available), null);
  assert.equal(parsePriority(["duplicate-id", "missing-title", "fake-code"], available), null);
  assert.equal(parsePriority(["duplicate-id"], available), null);
});
