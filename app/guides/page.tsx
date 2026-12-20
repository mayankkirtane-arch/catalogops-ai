import { Icon } from "../ui/brand";
import Link from "next/link";
import { pageMetadata } from "../site";
import { guides } from "./content";

export const metadata = pageMetadata("Shopify & Google Shopping Feed Guides | CatalogOps AI",
  "Step-by-step troubleshooting for invalid GTINs, price mismatches, and missing feed attributes.", "/guides");

export default function Guides() {
  return <main className="marketing resource-page"><header className="resource-heading"><h1>Product feed troubleshooting guides</h1><p>Find the right fix for common Shopify and Google Shopping feed issues.</p></header><div className="resource-grid">
    {guides.map((guide) => <section key={guide.slug}><span className="resource-icon"><Icon name="report" size={24}/></span><h2><Link href={"/guides/" + guide.slug}>{guide.title}</Link></h2><p>{guide.description}</p><Link className="text-action" href={"/guides/" + guide.slug}>Read guide <Icon name="arrow" size={16}/></Link></section>)}
  </div><section className="resource-cta"><div><h2>Find issues in your own catalog</h2><p>Run a free audit to see which CSV rows need attention.</p></div><Link className="button-link" href="/feed-checker">Check your CSV <Icon name="arrow"/></Link></section></main>;
}
