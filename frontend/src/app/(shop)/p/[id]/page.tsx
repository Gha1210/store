import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ProductBuy from "@/components/shop/ProductBuy";
import ProductCard from "@/components/shop/ProductCard";
import { getMeta, getProduct, getProducts, NotFoundError, SITE_URL } from "@/lib/shop-server";
import type { ProductView } from "@/lib/shop-types";

type Props = { params: Promise<{ id: string }> };

async function load(id: string): Promise<ProductView | null> {
  try {
    return await getProduct(id);
  } catch (e) {
    if (e instanceof NotFoundError) return null;
    throw e;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).id);
  if (!p) return { title: "القطعة غير متوفرة" };
  const description = (p.description?.trim() || `${p.name} من قسم ${p.category.name}`).slice(0, 155);
  const image = p.images[0]?.url;
  return {
    title: p.name,
    description,
    alternates: { canonical: `/p/${p.id}` },
    openGraph: { title: p.name, description, images: image ? [image] : undefined, type: "website" },
  };
}

export default async function ProductPage({ params }: Props) {
  const p = await load((await params).id);
  if (!p) notFound();
  const [meta, related] = await Promise.all([getMeta(), getProducts({ category: p.category.slug, size: 5 })]);
  const more = related.items.filter((r) => r.id !== p.id).slice(0, 4);

  // structured data so search engines can show price and stock
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.description ?? undefined,
    image: p.images.map((i) => i.url),
    category: p.category.name,
    offers: {
      "@type": "Offer",
      url: `${SITE_URL}/p/${p.id}`,
      priceCurrency: "JOD",
      price: p.salePrice.toFixed(2),
      availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav className="sh-crumbs" aria-label="المسار">
        <Link href="/">الرئيسية</Link><span>/</span>
        <Link href={`/c/${p.category.slug}`}>{p.category.name}</Link><span>/</span>
        <span>{p.name}</span>
      </nav>
      <ProductBuy p={p} deliveryFee={meta.deliveryFee} storeWhatsapp={meta.storeWhatsapp} />

      {more.length > 0 && (
        <section className="sh-section" aria-labelledby="more">
          <div className="sh-section-head">
            <h2 id="more">قد يعجبك أيضاً</h2>
            <Link href={`/c/${p.category.slug}`}>المزيد من {p.category.name}</Link>
          </div>
          <div className="pc-grid">{more.map((r) => <ProductCard key={r.id} p={r} />)}</div>
        </section>
      )}
    </>
  );
}
