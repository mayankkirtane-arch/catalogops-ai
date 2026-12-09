import Link from "next/link";
import FeedImport from "../feed-import";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("Self-Serve Product Feed Audits for Agencies | CatalogOps AI",
  "Check client Shopify and Google Shopping feeds and export labeled audit reports from your browser.", "/agencies");

export default function Agencies() {
  return <main className="workspace">
    <div className="workspace-nav" aria-label="Audit tools">
      <Link href="/agencies" aria-current="page">Feed audit</Link><Link href="/compare">Verify revisions</Link>
    </div>
    <header className="workspace-banner">
      <h1>Agency feed audit</h1>
      <p>Check a client’s feed, review the affected rows, and download a report to share.</p>
      <div className="actions"><Link href="/compare">Verify a revised feed</Link><Link href="/sample-report">View sample report</Link></div>
    </header>
    <FeedImport agency aiEnabled={false} />
  </main>;
}
