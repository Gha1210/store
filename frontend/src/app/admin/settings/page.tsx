"use client";

import { useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import type { BlockedPhone, StoreSettings } from "@/lib/types";
import { dateTime, priceError, toNum } from "@/lib/format";
import Icon from "@/components/Icon";

export default function SettingsPage() {
  const [s, setS] = useState({ deliveryFee: "", cliqAlias: "", storeWhatsapp: "", maxOpenOrders: "" });
  const [blocked, setBlocked] = useState<BlockedPhone[] | null>(null);
  const [block, setBlock] = useState({ phone: "", reason: "" });
  const [loaded, setLoaded] = useState(false);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", again: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api<StoreSettings>("admin/settings")
      .then((x) => { setS(fromApi(x)); setLoaded(true); })
      .catch((e) => setError((e as Error).message));
    api<BlockedPhone[]>("admin/blocked-phones").then(setBlocked).catch((e) => setError((e as Error).message));
  }, []);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setError(""); setMsg("");
    try { await fn(); setMsg(ok); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const saveStore = () => {
    const bad = priceError("رسوم التوصيل", s.deliveryFee);
    if (bad) { setMsg(""); setError(bad); return; }
    const max = toNum(s.maxOpenOrders);
    if (max === null || !Number.isInteger(max) || max < 0 || max > 50) {
      setMsg(""); setError("حد الطلبات المفتوحة رقم صحيح من 0 إلى 50"); return;
    }
    run(async () => {
      const x = await api<StoreSettings>("admin/settings", {
        method: "PUT", ...json({ ...s, deliveryFee: toNum(s.deliveryFee), maxOpenOrders: max }),
      });
      setS(fromApi(x));
    }, "تم حفظ الإعدادات");
  };

  const addBlock = () => run(async () => {
    setBlocked(await api<BlockedPhone[]>("admin/blocked-phones", { method: "POST", ...json(block) }));
    setBlock({ phone: "", reason: "" });
  }, "تم حظر الرقم");

  const unblock = (phone: string) => {
    if (!confirm(`إلغاء حظر ${phone}؟ سيتمكن من الطلب عبر الموقع مجدداً.`)) return;
    run(async () => {
      setBlocked(await api<BlockedPhone[]>(`admin/blocked-phones/${phone}`, { method: "DELETE" }));
    }, "تم إلغاء الحظر");
  };

  const changePassword = () => {
    if (pw.newPassword.length < 8) { setMsg(""); setError("كلمة السر الجديدة 8 أحرف على الأقل"); return; }
    if (pw.newPassword !== pw.again) { setMsg(""); setError("تأكيد كلمة السر لا يطابق"); return; }
    run(async () => {
      await api("auth/password", { method: "POST", ...json({ currentPassword: pw.currentPassword, newPassword: pw.newPassword }) });
      setPw({ currentPassword: "", newPassword: "", again: "" });
    }, "تم تغيير كلمة السر");
  };

  return (
    <>
      <div className="page-head"><h1>الإعدادات</h1></div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h2>المتجر</h2></div>
          {!loaded ? <div className="loading">جارٍ التحميل...</div> : (
            <>
              <div className="form-grid one">
                <label className="field">رسوم التوصيل على الزبونة (د.أ)
                  <input className="input" value={s.deliveryFee} onChange={(e) => setS({ ...s, deliveryFee: e.target.value })} inputMode="decimal" dir="ltr" />
                  <span className="opt">تُنسخ على كل طلب جديد. الطلبات السابقة تحتفظ برسومها.</span>
                </label>
                <label className="field">اسم كليك (CliQ) لتحويل الدفع
                  <input className="input" value={s.cliqAlias} onChange={(e) => setS({ ...s, cliqAlias: e.target.value })} dir="ltr" placeholder="AYLASTORE" />
                  <span className="opt">يظهر في الطلب لمن تدفع بكليك.</span>
                </label>
                <label className="field">رقم واتساب المتجر
                  <input className="input" value={s.storeWhatsapp} onChange={(e) => setS({ ...s, storeWhatsapp: e.target.value })} inputMode="tel" dir="ltr" placeholder="07XXXXXXXX" />
                  <span className="opt">يُطبع على ملصق الشحن ويظهر في المتجر لزر واتساب.</span>
                </label>
                <label className="field">حد الطلبات المفتوحة لكل رقم (الموقع)
                  <input className="input" value={s.maxOpenOrders} onChange={(e) => setS({ ...s, maxOpenOrders: e.target.value })} inputMode="numeric" dir="ltr" />
                  <span className="opt">كم طلباً من الموقع يمكن لرقم واحد أن يكون عنده ولم يصل بعد. 0 = بلا حد. طلبات الموظفين لا تُحسب.</span>
                </label>
              </div>
              <div className="form-actions"><button className="btn btn-primary" disabled={busy} onClick={saveStore}>حفظ</button></div>
            </>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2>كلمة السر الخاصة بك</h2></div>
          <div className="form-grid one">
            <label className="field">كلمة السر الحالية<input className="input" type="password" dir="ltr" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></label>
            <label className="field">كلمة السر الجديدة <span className="opt">(8 أحرف على الأقل)</span><input className="input" type="password" dir="ltr" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></label>
            <label className="field">تأكيد كلمة السر الجديدة<input className="input" type="password" dir="ltr" autoComplete="new-password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} /></label>
          </div>
          <div className="form-actions"><button className="btn" disabled={busy || !pw.currentPassword} onClick={changePassword}>تغيير كلمة السر</button></div>
        </section>
      </div>

      <section className="card" aria-labelledby="blocked-title">
        <div className="card-head"><h2 id="blocked-title">الأرقام المحظورة من الطلب عبر الموقع</h2></div>
        <p className="section-note" style={{ marginTop: 0 }}>
          الرقم المحظور لا يستطيع الطلب من الموقع ولا فتح حساب، وحسابه إن وُجد يُوقف. الموظفون يستطيعون إدخال طلب له يدوياً.
        </p>
        <div className="toolbar" style={{ marginBottom: 16 }}>
          <input className="input" style={{ flex: "0 1 180px" }} placeholder="07XXXXXXXX" aria-label="رقم الهاتف" inputMode="tel" dir="ltr"
                 value={block.phone} onChange={(e) => setBlock({ ...block, phone: e.target.value })} />
          <input className="input" style={{ flex: "1 1 220px" }} placeholder="السبب (اختياري)" aria-label="سبب الحظر"
                 value={block.reason} onChange={(e) => setBlock({ ...block, reason: e.target.value })} />
          <button className="btn btn-danger" disabled={busy || !block.phone.trim()} onClick={addBlock}>حظر الرقم</button>
        </div>
        {!blocked ? <div className="loading">جارٍ التحميل...</div> : blocked.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>لا توجد أرقام محظورة.</p>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الرقم</th><th>السبب</th><th>طلبات الموقع</th><th>حُظر</th><th></th></tr></thead>
              <tbody>
                {blocked.map((b) => (
                  <tr key={b.phone}>
                    <td className="full">
                      <span className="num" dir="ltr">{b.phone}</span>
                      {b.lastCustomerName && <div className="sub muted">{b.lastCustomerName}</div>}
                    </td>
                    <td data-label="السبب">{b.reason ?? <span className="muted">—</span>}</td>
                    <td data-label="طلبات الموقع">{b.websiteOrders}</td>
                    <td data-label="حُظر"><span className="nowrap">{dateTime(b.createdAt)}</span>
                      {b.blockedByName && <div className="sub muted">{b.blockedByName}</div>}</td>
                    <td className="push"><button className="btn btn-small" disabled={busy} onClick={() => unblock(b.phone)}>إلغاء الحظر</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function fromApi(x: StoreSettings) {
  return { deliveryFee: x.deliveryFee.toFixed(2), cliqAlias: x.cliqAlias, storeWhatsapp: x.storeWhatsapp, maxOpenOrders: String(x.maxOpenOrders) };
}
