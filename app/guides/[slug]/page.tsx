import { Icon } from "../../ui/brand";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pageMetadata } from "../../site";
import { guides } from "../content";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return guides.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const guide = guides.find((entry) => entry.slug === slug);
  return guide ? pageMetadata(guide.title + " | CatalogOps AI", guide.description, "/guides/" + slug) : {};
}

export default async function Guide({ params }: Props) {
  const { slug } = await params;
  const guide = guides.find((entry) => entry.slug === slug);
  if (!guide) notFound();
  return <main className="marketing guide-page">
    <header className="guide-header"><Link className="guide-back" href="/guides">← All feed guides</Link><h1>{guide.title}</h1><p>{guide.description}</p></header>
    <div className="guide-layout"><article className="guide-content">
    <section id="worked-example"><h2>Worked example</h2><p>{guide.example}</p></section>
    <section id="what-to-check"><h2>What to check</h2><ol>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol><p>{guide.limit}</p>
      <a href={guide.source}>Google Merchant Center documentation</a>
    </section>
    <div className="actions"><Link className="button-link" href="/feed-checker">Check your CSV <Icon name="arrow"/></Link></div></article>
    <aside className="guide-related"><nav aria-label="In this guide"><h2>On this page</h2><a href="#worked-example">Worked example</a><a href="#what-to-check">What to check</a></nav><nav aria-label="Related guides"><h2>Related guides</h2>{guides.filter(entry=>entry.slug!==slug).map(entry=><Link href={"/guides/"+entry.slug} key={entry.slug}>{entry.title}</Link>)}</nav></aside>
    </div>
  </main>;
}
