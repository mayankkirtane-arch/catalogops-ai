import Link from "next/link";
import ClientWorkspace from "./workspace";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("Client Audit Workspace | CatalogOps AI",
  "Organize client feed audits and revision reports in a self-serve workspace.", "/clients");

export default function ClientsPage() {
  return <main className="workspace">
    <nav className="workspace-nav" aria-label="Agency tools">
      <Link href="/clients" aria-current="page">Clients</Link><Link href="/agencies">Feed audit</Link><Link href="/compare">Verify revisions</Link>
    </nav>
    <header className="workspace-banner">
      <h1>Client projects</h1>
      <p>Keep each store’s audit history together. Reports are saved in this browser. Download copies for your team or before clearing site data.</p>
      <div className="actions"><Link href="/workspace">Open shared agency workspace</Link></div>
    </header>
    <ClientWorkspace />
  </main>;
}
