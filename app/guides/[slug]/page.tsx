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
  return <main className="prose marketing">
    <Link href="/guides">All feed guides</Link>
    <h1>{guide.title}</h1><p>{guide.description}</p>
    <section><h2>Worked example</h2><p>{guide.example}</p></section>
    <section><h2>What to check</h2><ol>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol><p>{guide.limit}</p>
      <a href={guide.source}>Google Merchant Center documentation</a>
    </section>
    <div className="actions"><Link className="button-link" href="/feed-checker">Check your CSV</Link><Link href="/paid-audit">Request a human review</Link></div>
  </main>;
}
