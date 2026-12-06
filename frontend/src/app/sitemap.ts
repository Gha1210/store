import type { MetadataRoute } from "next";
import { getMeta, getProducts, SITE_URL } from "@/lib/shop-server";

// Rebuilt at most once an hour: new products show up for search engines without a deploy.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = ["", "/search", "/track", "/delivery", "/contact", "/about"]
    .map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: "weekly", priority: p === "" ? 1 : 0.4 }));
  try {
    const meta = await getMeta();
    for (const c of meta.categories) {
      pages.push({ url: `${SITE_URL}/c/${c.slug}`, changeFrequency: "daily", priority: 0.8 });
    }
    // 48 per page is the API maximum; a boutique catalogue fits in a few pages
    for (let page = 0; page < 20; page++) {
      const res = await getProducts({ page, size: 48 });
      for (const p of res.items) pages.push({ url: `${SITE_URL}/p/${p.id}`, changeFrequency: "weekly", priority: 0.6 });
      if ((page + 1) * res.size >= res.total) break;
    }
  } catch {
    // backend unreachable: still serve the fixed pages
  }
  return pages;
}
