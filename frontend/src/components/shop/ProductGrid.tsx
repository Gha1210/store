import Link from "next/link";
import type { ProductPage } from "@/lib/shop-types";
import { pieces, SORTS } from "@/lib/shop-types";
import ProductCard from "./ProductCard";

/** Sort links, the grid and page links. Plain links, so every page is a real address Google can follow. */
export default function ProductGrid({ page, basePath, params, sort, empty }: {
  page: ProductPage;
  basePath: string;
  params?: Record<string, string>;
  sort: string;
  empty: React.ReactNode;
}) {
  const href = (extra: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams(params);
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined || v === "" || v === 0 || v === "new") qs.delete(k); else qs.set(k, String(v));
    }
    const s = qs.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const pages = Math.ceil(page.total / page.size);

  if (page.total === 0) return <div className="sh-empty">{empty}</div>;
  // an old or typed link past the last page
  if (page.items.length === 0) {
    return (
      <div className="sh-empty">
        <p>هذه الصفحة فارغة.</p>
        <Link href={href({ sort, page: undefined })} className="sh-btn sh-btn-ghost">العودة للصفحة الأولى</Link>
      </div>
    );
  }

  return (
    <>
      <div className="sh-sortbar">
        <span className="sh-muted">{pieces(page.total)}</span>
        <nav className="sh-sorts" aria-label="الترتيب">
          {SORTS.map((s) => (
            <Link key={s.value} href={href({ sort: s.value, page: undefined })} aria-current={sort === s.value ? "true" : undefined}
                  className={sort === s.value ? "active" : undefined} scroll={false}>{s.label}</Link>
          ))}
        </nav>
      </div>
      <div className="pc-grid">
        {page.items.map((p, i) => <ProductCard key={p.id} p={p} priority={i < 4} />)}
      </div>
      {pages > 1 && (
        <nav className="sh-pager" aria-label="الصفحات">
          {Array.from({ length: pages }, (_, i) => (
            <Link key={i} href={href({ sort, page: i })} aria-current={i === page.page ? "page" : undefined}
                  className={i === page.page ? "active" : undefined}>{i + 1}</Link>
          ))}
        </nav>
      )}
    </>
  );
}
