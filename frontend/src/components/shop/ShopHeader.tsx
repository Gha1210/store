"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { itemCount, useCart } from "@/lib/cart";
import { pieces, type ShopCategory } from "@/lib/shop-types";
import ShopBrand from "./ShopBrand";

export default function ShopHeader({ categories, signedIn }: { categories: ShopCategory[]; signedIn: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const count = itemCount(useCart());
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [q, setQ] = useState("");

  // close the drawers whenever the page changes
  const [path, setPath] = useState(pathname);
  if (path !== pathname) { setPath(pathname); setMenu(false); setSearch(false); }
  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menu]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const term = q.trim();
    if (term) router.push(`/search?q=${encodeURIComponent(term)}`);
  }

  return (
    <>
    <header className="sh-header">
      <div className="sh-bar">
        <button className="sh-icon sh-only-mobile" aria-label="القائمة" aria-expanded={menu} onClick={() => setMenu(true)}>
          <Icon name="menu" size={24} />
        </button>
        <Link href="/" className="sh-logo" aria-label="AYLA Store — الرئيسية"><ShopBrand /></Link>

        <nav className="sh-nav" aria-label="الأقسام">
          {categories.map((c) => (
            <Link key={c.slug} href={`/c/${c.slug}`} className={pathname === `/c/${c.slug}` ? "active" : undefined}>{c.name}</Link>
          ))}
        </nav>

        <div className="sh-tools">
          <button className="sh-icon" aria-label="بحث" aria-expanded={search} onClick={() => setSearch((s) => !s)}>
            <Icon name="search" size={22} />
          </button>
          <Link href="/account" className="sh-icon" aria-label={signedIn ? "حسابي" : "تسجيل الدخول"}>
            <Icon name="user" size={22} />
          </Link>
          <Link href="/cart" className="sh-icon sh-bag" aria-label={count ? `السلة، ${pieces(count)}` : "السلة فارغة"}>
            <Icon name="bag" size={23} />
            {count > 0 && <span className="sh-count">{count}</span>}
          </Link>
        </div>
      </div>

      {search && (
        <form className="sh-search" role="search" onSubmit={submit}>
          <input className="sh-input" autoFocus type="search" placeholder="ابحثي عن موديل، لون أو قسم" aria-label="بحث"
                 value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="sh-btn" type="submit">بحث</button>
        </form>
      )}
    </header>

      {/* outside the header: its backdrop blur would otherwise trap this fixed panel inside the header box */}
      {menu && (
        <div className="sh-drawer-wrap" onClick={() => setMenu(false)}>
          <aside className="sh-drawer" aria-label="القائمة" onClick={(e) => e.stopPropagation()}>
            <div className="sh-drawer-head">
              <ShopBrand />
              <button className="sh-icon" aria-label="إغلاق" onClick={() => setMenu(false)}><Icon name="close" size={24} /></button>
            </div>
            <nav className="sh-drawer-nav" aria-label="الأقسام">
              <Link href="/">الرئيسية</Link>
              {categories.map((c) => <Link key={c.slug} href={`/c/${c.slug}`}>{c.name}</Link>)}
            </nav>
            <nav className="sh-drawer-links" aria-label="روابط">
              <Link href="/track">تتبع طلبك</Link>
              <Link href="/account">{signedIn ? "حسابي وطلباتي" : "تسجيل الدخول / حساب جديد"}</Link>
              <Link href="/delivery">التوصيل والإرجاع</Link>
              <Link href="/contact">تواصلي معنا</Link>
            </nav>
          </aside>
        </div>
      )}
    </>
  );
}
