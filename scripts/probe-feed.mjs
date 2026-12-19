import { downloadFeed } from "../app/workspace/feed-source.ts";
import { auditMonitoredFeed } from "../app/workspace/monitor-audit.ts";

// Keep URLs (which may contain tokens) out of command arguments and output.
const url = process.env.FEED_PROBE_URL;
if (!url) {
  console.error("Set FEED_PROBE_URL to a public HTTPS CSV URL before running the probe.");
  process.exitCode = 1;
} else {
  try {
    const csv = await downloadFeed(url);
    const { summary, snapshot } = auditMonitoredFeed(csv);
    console.log(JSON.stringify({
      status: "success", profile: snapshot.profile,
      products: summary.products, variants: summary.variants,
      errors: summary.errors, warnings: summary.warnings,
      affectedRows: summary.affectedRows, unmatched: summary.unmatched,
    }, null, 2));
  } catch (error) {
    // Network errors can contain hostnames or URL paths. Never print them.
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    const known = ["EAI_AGAIN", "ENOTFOUND", "EAI_FAIL", "EACCES", "EPERM", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENETUNREACH", "EHOSTUNREACH"];
    console.error(JSON.stringify({ status: "failed", reason: known.includes(code) ? code : "Feed validation or network check failed." }));
    process.exitCode = 1;
  }
}
