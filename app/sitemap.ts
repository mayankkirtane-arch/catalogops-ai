import type { MetadataRoute } from "next";
import { publicOrigin } from "./site";
import { guides } from "./guides/content";
import { tools } from "./tools/content";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = publicOrigin();
  if (!origin) return [];
  return ["/", "/feed-checker", "/agencies", "/compare", "/sample-report", "/guides", "/pricing",
    ...guides.map(({ slug }) => "/guides/" + slug), ...tools.map(({slug})=>"/tools/"+slug)].map((path) => ({ url: new URL(path, origin).href }));
}
