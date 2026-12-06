import Link from "next/link";
import ShopHeader from "@/components/shop/ShopHeader";
import ShopBrand from "@/components/shop/ShopBrand";
import { WhatsAppIcon } from "@/app/print/BrandIcons";
import { whatsapp } from "@/lib/format";
import { getCustomer, getMeta } from "@/lib/shop-server";
import "./shop.css";

/** The customer storefront: Arabic, right to left, built for phones first. */
export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [meta, customer] = await Promise.all([getMeta(), getCustomer()]);
  return (
    <div className="shop">
      <a href="#main" className="sh-skip">تخطي إلى المحتوى</a>
      <div className="sh-announce">
        <span>توصيل لكل محافظات الأردن</span>
        <span aria-hidden="true">·</span>
        <span>عاينيها قبل ما تدفعي</span>
      </div>
      <ShopHeader categories={meta.categories} signedIn={customer !== null} />
      <main id="main" className="sh-main">{children}</main>

      <footer className="sh-footer">
        <div className="sh-footer-in">
          <div className="sh-footer-brand">
            <ShopBrand light />
            <p>أزياء نسائية مختارة بعناية: جاكيتات، بلايز، فساتين وتريننغ.</p>
            <div className="sh-social">
              {meta.storeWhatsapp && (
                <a href={whatsapp(meta.storeWhatsapp)} target="_blank" rel="noreferrer" aria-label="واتساب">
                  <WhatsAppIcon className="sh-social-icon" />
                </a>
              )}
            </div>
          </div>
          <nav aria-label="الأقسام">
            <h2>تسوّقي</h2>
            {meta.categories.map((c) => <Link key={c.slug} href={`/c/${c.slug}`}>{c.name}</Link>)}
          </nav>
          <nav aria-label="المساعدة">
            <h2>مساعدة</h2>
            <Link href="/track">تتبع طلبك</Link>
            <Link href="/delivery">التوصيل والإرجاع</Link>
            <Link href="/contact">تواصلي معنا</Link>
            <Link href="/about">من نحن</Link>
          </nav>
        </div>
        <p className="sh-copy">© {new Date().getFullYear()} AYLA Store</p>
      </footer>
    </div>
  );
}
