"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";
import Brand from "@/components/Brand";
import type { Area } from "@/lib/types";
import { useNewWebsiteOrders } from "@/lib/useNewWebsiteOrders";

type Item = { href: string; label: string; icon: IconName };
type Group = { title?: string; items: Item[] };

const adminNav: Group[] = [
  { items: [{ href: "/admin", label: "لوحة التحكم", icon: "dashboard" }] },
  { title: "المبيعات", items: [
    { href: "/admin/orders", label: "الطلبات", icon: "orders" },
    { href: "/admin/customers", label: "الزبائن", icon: "user" },
    { href: "/admin/ads", label: "الإعلانات", icon: "megaphone" },
  ] },
  { title: "البضاعة", items: [
    { href: "/admin/products", label: "الموديلات", icon: "hanger" },
    { href: "/admin/inventory", label: "الجرد", icon: "boxes" },
    { href: "/admin/reports/products", label: "أداء الموديلات", icon: "chart" },
  ] },
  // The cash box, expenses, salaries and purchases are tabs inside this one page (app/admin/finance/layout.tsx).
  { items: [{ href: "/admin/finance", label: "المالية", icon: "wallet" }] },
  { title: "الفريق", items: [
    { href: "/admin/employees", label: "الموظفون والدوام", icon: "team" },
    { href: "/admin/approvals", label: "الموافقات", icon: "approve" },
    { href: "/admin/notes", label: "الملاحظات العامة", icon: "note" },
  ] },
  { items: [
    { href: "/admin/activity", label: "سجل العمليات", icon: "history" },
    { href: "/admin/settings", label: "الإعدادات", icon: "sliders" },
  ] },
];

// Employees: no money screens. The backend enforces the same split.
const staffNav: Group[] = [
  { items: [
    { href: "/staff", label: "الرئيسية", icon: "home" },
    { href: "/staff/orders", label: "الطلبات", icon: "orders" },
    { href: "/staff/inventory", label: "الجرد", icon: "boxes" },
    { href: "/staff/leave", label: "دوامي وإجازاتي", icon: "calendar" },
    { href: "/staff/account", label: "حسابي", icon: "user" },
  ] },
];

export default function Sidebar({ name, area }: { name: string; area: Area }) {
  const home = `/${area}`;
  const groups = area === "admin" ? adminNav : staffNav;
  const pathname = usePathname();
  const router = useRouter();
  const navRef = useRef<HTMLElement>(null);
  const newOrders = useNewWebsiteOrders();
  const ordersHref = `${home}/orders`;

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
      <Link href={home} className="brand" aria-label={area === "admin" ? "AYLA Store — لوحة التحكم" : "AYLA Store — الرئيسية"}>
        <Brand sub={area === "admin" ? "لوحة الإدارة" : "فريق المتجر"} />
      </Link>
      <nav ref={navRef} className="nav-list" aria-label="القائمة الرئيسية">
        {groups.map((g, gi) => (
          <div key={gi} style={{ display: "contents" }}>
            {g.title && <div className="nav-group">{g.title}</div>}
            {g.items.map((i) => {
              const active = i.href === home ? pathname === home : pathname.startsWith(i.href);
              const badge = i.href === ordersHref && newOrders > 0;
              return (
                <Link key={i.href} href={badge ? `${i.href}?new=1` : i.href} className={active ? "nav active" : "nav"}
                      aria-current={active ? "page" : undefined}
                      title={badge ? `${newOrders} طلب جديد من الموقع لم يتعامل معه أحد بعد` : undefined}>
                  <Icon name={i.icon} size={18} />
                  {i.label}
                  {badge && <span className="nav-badge" aria-label={`${newOrders} جديد`}>{newOrders}</span>}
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
