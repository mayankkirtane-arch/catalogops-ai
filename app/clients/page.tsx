import { ToolHeader } from "../ui/tool-header";
import Link from "next/link";
import ClientWorkspace from "./workspace";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("Client Audit Workspace | CatalogOps AI",
  "Organize client feed audits and revision reports in a self-serve workspace.", "/clients");

export default function ClientsPage() {
  return <main className="workspace tool-page"><ToolHeader active="/clients" title="Client projects" description="Organize audit history and revision reports in this browser. Export copies before clearing site data."><Link className="button-link" href="/workspace">Open shared agency workspace</Link></ToolHeader>
    <ClientWorkspace />
  </main>;
}
