import Link from "next/link";
import { notFound } from "next/navigation";
import { pageMetadata } from "../../site";
import { tools } from "../content";

type Props={params:Promise<{tool:string}>};
export function generateStaticParams(){return tools.map(({slug})=>({tool:slug}));}
export async function generateMetadata({params}:Props){
  const {tool}=await params;
  const entry=tools.find(t=>t.slug===tool);
  return entry?pageMetadata(entry.title+" | CatalogOps AI",entry.description,"/tools/"+entry.slug):{};
}
export default async function ToolPage({params}:Props){
  const {tool}=await params;
  const entry=tools.find(t=>t.slug===tool);
  if(!entry)notFound();
  return <main className="prose marketing">
    <h1>{entry.title}</h1><p>{entry.description}</p>
    <div className="actions"><Link className="button-link" href="/feed-checker">Check a CSV</Link></div>
    <section><h2>How to check your feed</h2><ol>{entry.steps.map(step=><li key={step}>{step}</li>)}</ol></section>
    <section><h2>Example to investigate</h2><p>{entry.example}</p><p>{entry.limit}</p>
      <Link href={"/guides/"+entry.guide}>Read the troubleshooting guide</Link>
    </section>
    <section><h2>Related checker</h2>{tools.filter(t=>t.slug!==entry.slug).map(t=><Link key={t.slug} href={"/tools/"+t.slug}>{t.title}</Link>)}</section>
  </main>;
}
