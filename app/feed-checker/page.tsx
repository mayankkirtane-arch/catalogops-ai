import { ToolHeader } from "../ui/tool-header";
import FeedImport from "../feed-import";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("Free Product Feed Checker | CatalogOps AI",
  "Check a Shopify export or Google Shopping CSV for missing fields, invalid prices, GTIN errors, and duplicate IDs.", "/feed-checker");

export default function FeedChecker() {
  return <main className="workspace tool-page"><ToolHeader active="/feed-checker" title="Free product feed checker" description="Identify missing attributes, invalid prices, GTIN issues and duplicate IDs before you update your product feed."/><FeedImport aiEnabled={Boolean(process.env.OPENAI_API_KEY?.trim())} /></main>;
}
