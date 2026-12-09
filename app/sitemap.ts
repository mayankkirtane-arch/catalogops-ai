import type { MetadataRoute } from "next";
import { publicOrigin } from "./site";
import { guides } from "./guides/content";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = publicOrigin();
  if (!origin) return [];
  return ["/", "/feed-checker", "/paid-audit", "/agencies", "/sample-report", "/guides",
    ...guides.map(({ slug }) => "/guides/" + slug)].map((path) => ({ url: new URL(path, origin).href }));
}
