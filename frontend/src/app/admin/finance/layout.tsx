"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";

const tabs: { href: string; label: string; icon: IconName }[] = [
  { href: "/admin/finance", label: "الصندوق", icon: "wallet" },
  { href: "/admin/finance/expenses", label: "المصاريف", icon: "receipt" },
  { href: "/admin/finance/salaries", label: "الرواتب", icon: "team" },
  { href: "/admin/finance/purchases", label: "مشتريات البضاعة", icon: "boxes" },
];

/** The finance section is one sidebar item; its four screens are tabs. */
export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <>
      <nav className="subnav" aria-label="أقسام المالية">
        {tabs.map((t) => {
          const active = pathname === t.href;
          return (
            <Link key={t.href} href={t.href} className={active ? "subnav-item on" : "subnav-item"}
                  aria-current={active ? "page" : undefined}>
              <Icon name={t.icon} size={16} />{t.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </>
  );
}
