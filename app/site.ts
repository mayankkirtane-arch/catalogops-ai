import { publicPage } from "./site-public-pages.ts";
import type { Metadata } from "next";

export function publicOrigin() {
  try {
    const url = new URL(process.env.SITE_URL ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

export function pageMetadata(title: string, description: string, path: string): Metadata {
  description = publicPage(path)?.description ?? description;
  const origin = publicOrigin();
  const canonical = origin ? new URL(path, origin).href : undefined;
  return { title, description, alternates: canonical ? { canonical } : undefined,
    openGraph: { title, description, url: canonical, type: "website", siteName: "CatalogOps AI" } };
}
