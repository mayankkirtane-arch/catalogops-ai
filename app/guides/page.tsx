import Link from "next/link";
import { pageMetadata } from "../site";
import { guides } from "./content";
import { tools } from "../tools/content";

export const metadata = pageMetadata("Shopify & Google Shopping Feed Guides | CatalogOps AI",
  "Step-by-step troubleshooting for invalid GTINs, price mismatches, and missing feed attributes.", "/guides");

export default function Guides() {
  return <main className="marketing"><h1>Product feed troubleshooting guides</h1><div className="service-grid">
    {guides.map((guide) => <section key={guide.slug}><h2><Link href={"/guides/" + guide.slug}>{guide.title}</Link></h2><p>{guide.description}</p></section>)}
  </div><section><h2>Feed checking tools</h2><ul>{tools.map(t=><li key={t.slug}><Link href={"/tools/"+t.slug}>{t.title}</Link></li>)}</ul></section></main>;
}
