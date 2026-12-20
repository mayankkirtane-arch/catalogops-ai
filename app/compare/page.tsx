import { ToolHeader } from "../ui/tool-header";
import ComparisonWorkspace from "./workspace";
import { pageMetadata } from "../site";
import { cloudConfig } from "../workspace/config";

export const metadata = pageMetadata("Verify Product Feed Fixes | CatalogOps AI",
  "Compare baseline and revised Shopify or Google Shopping CSVs to verify cleared issues and catch new validation errors.", "/compare");

export default function ComparePage() {
  return <main className="workspace tool-page"><ToolHeader active="/compare" title="Verify feed revisions" description="Compare your original and revised CSV to confirm resolved issues and catch newly introduced errors."/>
    <ComparisonWorkspace cloudEnabled={Boolean(cloudConfig())} />
  </main>;
}
