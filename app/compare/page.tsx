import Link from "next/link";
import ComparisonWorkspace from "./workspace";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("Verify Product Feed Fixes | CatalogOps AI",
  "Compare baseline and revised Shopify or Google Shopping CSVs to verify cleared issues and catch new validation errors.", "/compare");

export default function ComparePage() {
  return <main className="workspace">
    <div className="workspace-nav" aria-label="Audit tools">
      <Link href="/agencies">Feed audit</Link><Link href="/compare" aria-current="page">Verify revisions</Link>
    </div>
    <header className="workspace-banner">
      <h1>Verify feed revisions</h1>
      <p>Compare a baseline and revised CSV to confirm which issues cleared and catch new ones. Both files stay in your browser.</p>
    </header>
    <ComparisonWorkspace />
  </main>;
}
