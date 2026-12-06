import type { Metadata } from "next";
import Link from "next/link";
import ProductGrid from "@/components/shop/ProductGrid";
import { getProducts, one } from "@/lib/shop-server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = one((await searchParams).q).trim();
  // search results are not pages of their own for Google; "all products" (no q) is
  return q ? { title: `بحث: ${q}`, robots: { index: false, follow: true } } : { title: "كل القطع", alternates: { canonical: "/search" } };
}

export default async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 80);
  const sort = one(sp.sort) || "new";
  const page = Math.max(0, parseInt(one(sp.page) || "0", 10) || 0);
  const products = await getProducts({ q, sort, page });

  return (
    <>
      <div className="sh-pagehead">
        <h1>{q ? <>نتائج البحث عن «{q}»</> : "كل القطع"}</h1>
      </div>
      <form className="sh-search" role="search" action="/search" style={{ padding: 0, marginBottom: 18 }}>
        <input className="sh-input" type="search" name="q" defaultValue={q} placeholder="ابحثي عن موديل، لون أو قسم" aria-label="بحث" />
        <button className="sh-btn" type="submit">بحث</button>
      </form>
      <ProductGrid page={products} basePath="/search" params={q ? { q } : undefined} sort={sort}
                   empty={<><p>لم نجد قطعاً تطابق بحثك. جرّبي كلمة أخرى أو لوناً.</p><Link href="/search" className="sh-btn sh-btn-ghost">عرض كل القطع</Link></>} />
    </>
  );
}
