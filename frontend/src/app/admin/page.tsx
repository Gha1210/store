import DashboardView from "@/components/DashboardView";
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

export default async function Dashboard() {
  const status = await backendStatus();
  return (
    <>
      <div className="page-head">
        <div>
          <h1>لوحة التحكم</h1>
          <div className="muted">الربح يُحسب يوم تسليم الطلب أو إرجاعه</div>
        </div>
        <span className={status.ok ? "pill pill-green" : "pill pill-red"}>{status.text}</span>
      </div>
      <DashboardView />
    </>
  );
}
