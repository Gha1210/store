"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { dateTime } from "@/lib/format";
import { shopApi, shopAuth } from "@/lib/shop-api";
import { jod, pieces, shopStatus, type Customer, type ShopOrderSummary } from "@/lib/shop-types";
import type { OrderStatus } from "@/lib/types";

const tone = (s: OrderStatus) =>
  s === "DELIVERED" ? "green" : s === "CANCELLED" || s === "RETURNED" || s === "REFUSED" ? "red" : s === "PENDING_PAYMENT" ? "amber" : "";

export default function AccountView({ customer }: { customer: Customer }) {
  const [orders, setOrders] = useState<ShopOrderSummary[] | null>(null);
  const [name, setName] = useState(customer.fullName);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    shopApi<ShopOrderSummary[]>("customer/orders").then(setOrders).catch((e) => setError((e as Error).message));
  }, []);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setMsg(""); setError("");
    try { await fn(); setMsg(ok); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function logout() {
    await shopAuth("logout").catch(() => {});
    window.location.assign("/");
  }

  return (
    <div className="sh-narrow sh-stack" style={{ maxWidth: 720 }}>
      <div className="sh-pagehead" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 0 }}>
        <div><h1>أهلاً {customer.fullName.split(" ")[0]}</h1><p dir="ltr" style={{ textAlign: "right" }}>{customer.phone}</p></div>
        <button className="sh-btn sh-btn-ghost" onClick={logout}>تسجيل الخروج</button>
      </div>

      {msg && <div className="sh-ok" role="status">{msg}</div>}
      {error && <div className="sh-error" role="alert">{error}</div>}

      <section className="sh-box" aria-labelledby="mine">
        <h2 id="mine">طلباتي</h2>
        {!orders ? <p className="sh-muted">جارٍ التحميل...</p> : orders.length === 0 ? (
          <div className="sh-empty" style={{ padding: "16px 0" }}>
            <p>لا توجد طلبات بعد. الطلبات التي تطلبينها وأنتِ مسجّلة الدخول تظهر هنا.</p>
            <Link href="/" className="sh-btn">تسوّقي الآن</Link>
          </div>
        ) : (
          <div className="ol">
            {orders.map((o) => (
              <Link key={o.orderNo} href={`/order/${o.orderNo}`}>
                <span className="cl-img">
                  {/* eslint-disable-next-line @next/next/no-img-element -- images come from our own storage */}
                  {o.imageUrl && <img src={o.imageUrl} alt="" />}
                </span>
                <span>
                  <span className="ol-no" style={{ display: "block" }}>{o.orderNo}</span>
                  <span className="sh-muted">{dateTime(o.createdAt)} · {pieces(o.itemCount)} · {jod(o.grandTotal)}</span>
                </span>
                <span className={`ol-st ${tone(o.status)}`}>{shopStatus[o.status]}</span>
              </Link>
            ))}
          </div>
        )}
        <p className="sh-muted" style={{ marginBottom: 0 }}>طلبات قديمة أو طلبتيها عن طريق الرسائل؟ <Link href="/track" className="sh-link">تتبعيها برقم الطلب</Link>.</p>
      </section>

      <section className="sh-box" aria-labelledby="me">
        <h2 id="me">بياناتي</h2>
        <form className="sh-fields" onSubmit={(e) => { e.preventDefault(); run(() => shopApi("customer/me", { method: "PUT", body: { fullName: name } }), "تم حفظ الاسم"); }}>
          <label className="sh-field">الاسم
            <input className="sh-input" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="sh-btn sh-btn-ghost" type="submit" disabled={busy || name.trim() === customer.fullName}>حفظ الاسم</button>
        </form>
      </section>

      <section className="sh-box" aria-labelledby="pw">
        <h2 id="pw">تغيير كلمة السر</h2>
        <form className="sh-fields" onSubmit={(e) => {
          e.preventDefault();
          run(async () => { await shopApi("auth/password", { body: pw }); setPw({ currentPassword: "", newPassword: "" }); }, "تم تغيير كلمة السر");
        }}>
          <label className="sh-field">كلمة السر الحالية
            <input className="sh-input" required type="password" dir="ltr" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          </label>
          <label className="sh-field">كلمة السر الجديدة <span className="hint">(8 أحرف على الأقل)</span>
            <input className="sh-input" required minLength={8} maxLength={72} type="password" dir="ltr" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          </label>
          <button className="sh-btn sh-btn-ghost" type="submit" disabled={busy}>تغيير كلمة السر</button>
        </form>
      </section>
    </div>
  );
}
