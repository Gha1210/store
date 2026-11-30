"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const items = [
  { href: "/admin", label: "لوحة التحكم" },
  { href: "/admin/orders", label: "الطلبات" },
  { href: "/admin/products", label: "الموديلات" },
  { href: "/admin/inventory", label: "الجرد" },
  { href: "/admin/employees", label: "الموظفون والدوام" },
  { href: "/admin/ads", label: "الإعلانات" },
  { href: "/admin/approvals", label: "الموافقات" },
  { href: "/admin/notes", label: "الملاحظات العامة" },
  { href: "/admin/settings", label: "الإعدادات" },
];

export default function Sidebar({ name }: { name: string }) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <aside className="sidebar">
      <div className="brand">متجري · الإدارة</div>
      {items.map((i) => {
        const active = i.href === "/admin" ? pathname === "/admin" : pathname.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={active ? "nav active" : "nav"}>
            {i.label}
          </Link>
        );
      })}
      <div className="sidebar-foot">
        <div className="muted-light">{name}</div>
        <button className="btn btn-ghost" onClick={logout}>تسجيل الخروج</button>
      </div>
    </aside>
  );
}
