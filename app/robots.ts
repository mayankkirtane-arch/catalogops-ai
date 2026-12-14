import type { MetadataRoute } from "next";
import { publicOrigin } from "./site";

export default function robots(): MetadataRoute.Robots {
  const origin = publicOrigin();
  return origin
    ? { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: origin + "/sitemap.xml" }
    : { rules: { userAgent: "*", disallow: "/" } };
}
