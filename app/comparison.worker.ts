import { importCatalog, parseFeed, suggestMapping } from "./catalog";
import { compareSnapshots } from "./comparison";
import { validateCatalog } from "./validation";

self.addEventListener("message", ({ data }: MessageEvent<{ baseline: string; revision: string }>) => {
  try {
    const snapshots = (["baseline", "revision"] as const).map((side) => {
      try {
        const feed = parseFeed(data[side]);
        const mapping = suggestMapping(feed.headers);
        if (feed.shopify ? mapping.productGroup < 0 : mapping.offerId < 0) {
          throw new Error("Use a Shopify export with a handle column or a Google Shopping CSV with an offer ID column.");
        }
        const { variants } = importCatalog(feed, mapping);
        if (!variants.length) throw new Error("The CSV has no offer rows to compare.");
        const profile = feed.shopify ? "shopify" as const : "google" as const;
        return { profile, variants, findings: validateCatalog(variants, profile) };
      } catch (error) {
        throw new Error(`${side === "baseline" ? "Baseline" : "Revised"} CSV: ${error instanceof Error ? error.message : "Could not read this feed."}`);
      }
    });
    self.postMessage({ result: compareSnapshots(snapshots[0], snapshots[1]) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Could not compare these feeds." });
  }
});
