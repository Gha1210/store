"use client";

import { useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import type { StoreSettings } from "@/lib/types";
import { priceError, toNum } from "@/lib/format";
import Icon from "@/components/Icon";

export default function SettingsPage() {
  const [s, setS] = useState({ deliveryFee: "", cliqAlias: "", storeWhatsapp: "" });
  const [loaded, setLoaded] = useState(false);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", again: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api<StoreSettings>("admin/settings")
      .then((x) => { setS({ deliveryFee: x.deliveryFee.toFixed(2), cliqAlias: x.cliqAlias, storeWhatsapp: x.storeWhatsapp }); setLoaded(true); })
      .catch((e) => setError((e as Error).message));
  }, []);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setError(""); setMsg("");
    try { await fn(); setMsg(ok); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const saveStore = () => {
    const bad = priceError("رسوم التوصيل", s.deliveryFee);
    if (bad) { setMsg(""); setError(bad); return; }
    run(async () => {
      const x = await api<StoreSettings>("admin/settings", { method: "PUT", ...json({ ...s, deliveryFee: toNum(s.deliveryFee) }) });
      setS({ deliveryFee: x.deliveryFee.toFixed(2), cliqAlias: x.cliqAlias, storeWhatsapp: x.storeWhatsapp });
    }, "تم حفظ الإعدادات");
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
                  <span className="opt">يُطبع على ملصق الشحن للاستفسارات.</span>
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
    </>
  );
}
