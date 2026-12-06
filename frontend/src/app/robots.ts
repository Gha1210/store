import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/shop-server";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/staff", "/login", "/print", "/api", "/account", "/cart", "/checkout", "/order"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
