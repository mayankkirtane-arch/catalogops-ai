import FeedImport from "../feed-import";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("Free Product Feed Checker | CatalogOps AI",
  "Check a Shopify export or Google Shopping CSV for missing fields, invalid prices, GTIN errors, and duplicate IDs.", "/feed-checker");

export default function FeedChecker() {
  return <main><h1>Free product feed checker</h1><FeedImport aiEnabled={Boolean(process.env.OPENAI_API_KEY?.trim())} /></main>;
}
