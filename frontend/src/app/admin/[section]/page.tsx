import { notFound } from "next/navigation";

const titles: Record<string, string> = {
  orders: "سجل الطلبات",
  products: "الموديلات",
  inventory: "الجرد",
  employees: "الموظفون والدوام",
  ads: "الإعلانات",
  approvals: "الموافقات",
  notes: "الملاحظات العامة",
  settings: "الإعدادات",
};

export default async function Section({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const title = titles[section];
  if (!title) notFound();
  return (
    <>
      <div className="page-head"><h1>{title}</h1></div>
      <div className="card"><p className="muted">هذه الصفحة قيد البناء، وستُربط بالخادم في خطوة لاحقة.</p></div>
    </>
  );
}
