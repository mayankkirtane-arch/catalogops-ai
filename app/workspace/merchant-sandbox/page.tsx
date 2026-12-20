import { notFound, redirect } from "next/navigation";
import { signedInWorkspace } from "../server";
import { MerchantSandbox } from "./simulator";

export const dynamic = "force-dynamic";

export default async function MerchantSandboxPage({ searchParams }: { searchParams: Promise<{ agency?: string; client?: string }> }) {
  if (process.env.VERCEL_ENV !== "preview" && process.env.NODE_ENV !== "development") notFound();
  if (!await signedInWorkspace()) redirect("/workspace");
  const { agency, client } = await searchParams;
  const params = new URLSearchParams();
  if (agency) params.set("agency", agency);
  if (client) params.set("client", client);
  return <main className="workspace-shell"><MerchantSandbox backHref={`/workspace?${params.toString()}#integrations`} /></main>;
}
