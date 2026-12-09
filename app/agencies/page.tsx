import Link from "next/link";
import FeedImport from "../feed-import";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("Self-Serve Product Feed Audits for Agencies | CatalogOps AI",
  "Check client Shopify and Google Shopping feeds and export labeled audit reports from your browser.", "/agencies");

export default function Agencies() {
  return <main>
    <h1>Run product feed audits for your clients</h1>
    <p>Check a client’s feed, review suggested fixes, and export a report to share. After editing the source feed, run the checker again to see which findings cleared.</p>
    <Link href="/sample-report">View a sample audit report</Link>
    <FeedImport agency aiEnabled={false} />
  </main>;
}
