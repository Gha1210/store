import Link from "next/link";
import StatCard from "@/components/StatCard";
import { ColorName, SizeTag, Stock } from "@/components/Garment";
import { BACKEND_URL } from "@/lib/backend";

async function backendStatus(): Promise<{ ok: boolean; text: string }> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/health`, { cache: "no-store" });
    const data = await res.json();
    return data.status === "UP" && data.db === "UP"
      ? { ok: true, text: "الخادم متصل" }
      : { ok: false, text: "مشكلة في قاعدة البيانات" };
  } catch {
    return { ok: false, text: "الخادم غير متصل" };
  }
}

// Sample data for the design. Step 5 replaces these with real dashboard queries.
const models = [
  { name: "جاكيت جلد أسود", sold: 46 },
  { name: "فستان سهرة", sold: 35 },
  { name: "تريننغ قطن", sold: 26 },
  { name: "بلوزة ستان", sold: 15 },
];
const lowStock = [
  { model: "جاكيت جلد", color: "أسود", size: "M", left: 1 },
  { model: "فستان سهرة", color: "أحمر", size: "S", left: 0 },
  { model: "تريننغ قطن", color: "رمادي", size: "L", left: 2 },
];

export default async function Dashboard() {
  const status = await backendStatus();
  const max = Math.max(...models.map((m) => m.sold));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>لوحة التحكم</h1>
          <div className="muted">أرقام تجريبية حتى يُربط التقرير بالطلبات</div>
        </div>
        <span className={status.ok ? "pill pill-green" : "pill pill-red"}>{status.text}</span>
      </div>

      <div className="ledger">
        <StatCard label="الطلبات" value="148" hint="12 طلباً جديداً اليوم" />
        <StatCard label="المبيعات" value="4,870" unit="د.أ" hint="قبل خصم التكاليف" />
        <StatCard label="تكلفة الإعلانات" value="620" unit="د.أ" hint="فيسبوك وإنستغرام" />
        <StatCard label="صافي الربح" value="1,340" unit="د.أ" hint="بعد الجملة والإعلانات والتوصيل" highlight />
      </div>

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h2>القطع المباعة لكل موديل</h2></div>
          {models.map((m) => (
            <div className="bar-row" key={m.name}>
              <span className="bar-name">{m.name}</span>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${(m.sold / max) * 100}%` }} /></div>
              <b>{m.sold}</b>
            </div>
          ))}
        </section>
        <section className="card">
          <div className="card-head">
            <h2>قارب على النفاد</h2>
            <Link href="/admin/inventory" className="link">افتح الجرد</Link>
          </div>
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الموديل</th><th>اللون</th><th>المقاس</th><th>المتبقي</th></tr></thead>
              <tbody>
                {lowStock.map((r) => (
                  <tr key={r.model + r.color + r.size} className="row">
                    <td className="full"><b>{r.model}</b></td>
                    <td><ColorName name={r.color} /></td>
                    <td><SizeTag size={r.size} /></td>
                    <td className="push"><Stock qty={r.left} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
