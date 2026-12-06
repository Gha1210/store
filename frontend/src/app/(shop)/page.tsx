import Link from "next/link";
import Icon from "@/components/Icon";
import ProductCard from "@/components/shop/ProductCard";
import { getMeta, getProducts } from "@/lib/shop-server";

export default async function ShopHome() {
  const meta = await getMeta();
  const [latest, ...firsts] = await Promise.all([
    getProducts({ size: 8 }),
    ...meta.categories.map((c) => getProducts({ category: c.slug, size: 1 })),
  ]);

  return (
    <>
      <section className="sh-hero">
        <span className="sh-hero-kicker" dir="ltr">AYLA STORE</span>
        <h1>إطلالتك اليومية، بلمسة أناقة</h1>
        <p>قطع مختارة بعناية تصلك لباب البيت. عاينيها عند الاستلام، وادفعي بعدها.</p>
        <Link href={latest.items.length ? "#new" : "/search"} className="sh-btn">تسوّقي الجديد</Link>
      </section>

      <section className="sh-section" aria-labelledby="cats">
        <div className="sh-section-head"><h2 id="cats">الأقسام</h2></div>
        <div className="sh-cats">
          {meta.categories.map((c, i) => {
            const img = firsts[i]?.items[0]?.imageUrl;
            return (
              <Link key={c.slug} href={`/c/${c.slug}`} className={img ? "sh-cat" : "sh-cat sh-cat-noimg"}>
                {/* eslint-disable-next-line @next/next/no-img-element -- images come from our own storage */}
                {img && <img src={img} alt="" loading="lazy" />}
                <span>{c.name}</span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="sh-section" id="new" aria-labelledby="new-title">
        <div className="sh-section-head">
          <h2 id="new-title">وصل حديثاً</h2>
          <Link href="/search">عرض الكل</Link>
        </div>
        {latest.items.length === 0 ? (
          <div className="sh-empty"><p>نجهّز التشكيلة الجديدة. تابعينا قريباً.</p></div>
        ) : (
          <div className="pc-grid">{latest.items.map((p, i) => <ProductCard key={p.id} p={p} priority={i < 2} />)}</div>
        )}
      </section>

      <section className="sh-promises" aria-label="لماذا AYLA">
        <div className="sh-promise"><Icon name="truck" size={26} /><div><b>توصيل لكل الأردن</b><span>رسوم توصيل ثابتة{meta.deliveryFee > 0 ? `: ${meta.deliveryFee.toFixed(2)} د.أ` : ""}</span></div></div>
        <div className="sh-promise"><Icon name="eye" size={26} /><div><b>عاينيها قبل الدفع</b><span>إذا ما عجبتك، رجّعيها للمندوب وادفعي التوصيل فقط</span></div></div>
        <div className="sh-promise"><Icon name="cash" size={26} /><div><b>الدفع عند الاستلام</b><span>أو بتحويل كليك إذا بتفضّلي</span></div></div>
      </section>
    </>
  );
}
