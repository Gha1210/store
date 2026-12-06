import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ProductGrid from "@/components/shop/ProductGrid";
import { getMeta, getProducts, one } from "@/lib/shop-server";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function category(slug: string) {
  const meta = await getMeta();
  return { meta, cat: meta.categories.find((c) => c.slug === slug) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { cat } = await category(slug);
  if (!cat) return {};
  return {
    title: cat.name,
    description: `تسوّقي ${cat.name} نسائية من AYLA Store. توصيل لكل محافظات الأردن والدفع عند الاستلام.`,
    alternates: { canonical: `/c/${cat.slug}` },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const { meta, cat } = await category(slug);
  if (!cat) notFound();
  const sort = one(sp.sort) || "new";
  const page = Math.max(0, parseInt(one(sp.page) || "0", 10) || 0);
  const products = await getProducts({ category: cat.slug, sort, page });

  return (
    <>
      <nav className="sh-crumbs" aria-label="المسار"><Link href="/">الرئيسية</Link><span>/</span><span>{cat.name}</span></nav>
      <div className="sh-pagehead"><h1>{cat.name}</h1></div>
      <nav className="sh-catchips" aria-label="الأقسام">
        {meta.categories.map((c) => (
          <Link key={c.slug} href={`/c/${c.slug}`} className={c.slug === cat.slug ? "active" : undefined}>{c.name}</Link>
        ))}
      </nav>
      <ProductGrid page={products} basePath={`/c/${cat.slug}`} sort={sort}
                   empty={<><p>لا توجد قطع في هذا القسم حالياً.</p><Link href="/" className="sh-btn sh-btn-ghost">العودة للرئيسية</Link></>} />
    </>
  );
}
