import { ToolHeader } from "../ui/tool-header";
import Link from "next/link";
import FeedImport from "../feed-import";
import { pageMetadata } from "../site";
import { cloudConfig } from "../workspace/config";

export const metadata = pageMetadata("Self-Serve Product Feed Audits for Agencies | CatalogOps AI",
  "Check client Shopify and Google Shopping feeds and export labeled audit reports from your browser.", "/agencies");

export default function Agencies() {
  return <main className="workspace tool-page"><ToolHeader active="/agencies" title="Agency feed audit" description="Review a client’s affected rows, prepare corrections and export an audit report to share."><Link href="/sample-report">View sample report</Link></ToolHeader>
    <FeedImport agency aiEnabled={false} cloudEnabled={Boolean(cloudConfig())} />
  </main>;
}
