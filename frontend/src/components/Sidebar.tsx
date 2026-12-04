"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";

type Item = { href: string; label: string; icon: IconName };
const groups: { title?: string; items: Item[] }[] = [
  { items: [{ href: "/admin", label: "لوحة التحكم", icon: "dashboard" }] },
  { title: "المبيعات", items: [
    { href: "/admin/orders", label: "الطلبات", icon: "orders" },
    { href: "/admin/ads", label: "الإعلانات", icon: "megaphone" },
  ] },
  { title: "البضاعة", items: [
    { href: "/admin/products", label: "الموديلات", icon: "hanger" },
    { href: "/admin/inventory", label: "الجرد", icon: "boxes" },
  ] },
  { title: "الفريق", items: [
    { href: "/admin/employees", label: "الموظفون والدوام", icon: "team" },
    { href: "/admin/approvals", label: "الموافقات", icon: "approve" },
    { href: "/admin/notes", label: "الملاحظات العامة", icon: "note" },
  ] },
  { items: [{ href: "/admin/settings", label: "الإعدادات", icon: "sliders" }] },
];

export default function Sidebar({ name }: { name: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const navRef = useRef<HTMLElement>(null);

  // On phones the nav scrolls sideways; keep the current page's link in view.
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <aside className="sidebar">
      <Link href="/admin" className="brand">
        <span className="brand-mark"><Icon name="hanger" size={20} /></span>
        <span>
          <div className="brand-name">متجري</div>
          <div className="brand-sub">لوحة الإدارة</div>
        </span>
      </Link>
      <nav ref={navRef} className="nav-list" aria-label="القائمة الرئيسية">
        {groups.map((g, gi) => (
          <div key={gi} style={{ display: "contents" }}>
            {g.title && <div className="nav-group">{g.title}</div>}
            {g.items.map((i) => {
              const active = i.href === "/admin" ? pathname === "/admin" : pathname.startsWith(i.href);
              return (
                <Link key={i.href} href={i.href} className={active ? "nav active" : "nav"}
                      aria-current={active ? "page" : undefined}>
                  <Icon name={i.icon} size={18} />
                  {i.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        <span className="avatar" aria-hidden="true">{name.trim().charAt(0)}</span>
        <span className="who">{name}</span>
        <button className="icon-btn" onClick={logout} title="تسجيل الخروج" aria-label="تسجيل الخروج">
          <Icon name="logout" size={18} />
        </button>
      </div>
    </aside>
  );
}
