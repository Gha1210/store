import StatCard from "@/components/StatCard";
import { BACKEND_URL } from "@/lib/backend";

async function backendStatus(): Promise<string> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/health`, { cache: "no-store" });
    const data = await res.json();
    return data.status === "UP" && data.db === "UP" ? "متصل" : "مشكلة في قاعدة البيانات";
  } catch {
    return "غير متصل";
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
  { model: "جاكيت جلد", variant: "أسود / M", left: 1 },
  { model: "فستان سهرة", variant: "أحمر / S", left: 0 },
  { model: "تريننغ قطن", variant: "رمادي / L", left: 2 },
];

export default async function Dashboard() {
  const status = await backendStatus();
  const max = Math.max(...models.map((m) => m.sold));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>لوحة التحكم</h1>
          <div className="muted">بيانات تجريبية للتصميم · الخادم: {status}</div>
        </div>
      </div>
      <div className="grid4">
        <StatCard label="عدد الطلبات" value="148" hint="12 طلب جديد اليوم" />
        <StatCard label="المبيعات" value="4,870 د.أ" hint="قبل خصم التكاليف" />
        <StatCard label="تكلفة الإعلانات" value="620 د.أ" hint="فيسبوك + إنستغرام" />
        <StatCard label="صافي الربح" value="1,340 د.أ" hint="بعد الجملة والإعلانات والتوصيل" highlight />
      </div>
      <div className="grid2">
        <div className="card">
          <h3>المبيعات لكل موديل</h3>
          {models.map((m) => (
            <div className="bar-row" key={m.name}>
              <span className="bar-name">{m.name}</span>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${(m.sold / max) * 92}%` }} /></div>
              <b>{m.sold}</b>
            </div>
          ))}
        </div>
        <div className="card">
          <h3>تنبيهات الجرد</h3>
          <table className="table">
            <thead><tr><th>الموديل</th><th>اللون / المقاس</th><th>المتبقي</th></tr></thead>
            <tbody>
              {lowStock.map((r) => (
                <tr key={r.model + r.variant}>
                  <td>{r.model}</td><td>{r.variant}</td>
                  <td><span className={r.left === 0 ? "pill pill-red" : "pill pill-amber"}>{r.left}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
