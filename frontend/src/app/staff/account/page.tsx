"use client";

import { useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import Icon from "@/components/Icon";

type Me = { fullName: string; phone: string };

export default function AccountPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", again: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => { api<Me>("auth/me").then(setMe).catch((e) => setError((e as Error).message)); }, []);

  async function change() {
    setMsg("");
    if (pw.newPassword.length < 8) { setError("كلمة السر الجديدة 8 أحرف على الأقل"); return; }
    if (pw.newPassword !== pw.again) { setError("تأكيد كلمة السر لا يطابق"); return; }
    setBusy(true); setError("");
    try {
      await api("auth/password", { method: "POST", ...json({ currentPassword: pw.currentPassword, newPassword: pw.newPassword }) });
      setPw({ currentPassword: "", newPassword: "", again: "" });
      setMsg("تم تغيير كلمة السر");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-head"><h1>حسابي</h1></div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h2>كلمة السر</h2></div>
          <div className="form-grid one">
            <label className="field">كلمة السر الحالية<input className="input" type="password" dir="ltr" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></label>
            <label className="field">كلمة السر الجديدة <span className="opt">(8 أحرف على الأقل)</span><input className="input" type="password" dir="ltr" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></label>
            <label className="field">تأكيد كلمة السر الجديدة<input className="input" type="password" dir="ltr" autoComplete="new-password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} /></label>
          </div>
          <div className="form-actions"><button className="btn btn-primary" disabled={busy || !pw.currentPassword} onClick={change}>تغيير كلمة السر</button></div>
        </section>

        <section className="card">
          <div className="card-head"><h2>بياناتي</h2></div>
          {!me ? <div className="loading">جارٍ التحميل...</div> : (
            <dl className="facts">
              <div><dt>الاسم</dt><dd>{me.fullName}</dd></div>
              <div><dt>رقم الدخول</dt><dd dir="ltr" style={{ textAlign: "end" }}>{me.phone}</dd></div>
            </dl>
          )}
          <p className="muted" style={{ margin: "16px 0 0" }}>لتغيير الاسم أو الرقم، أو إذا نسيت كلمة السر، تواصل مع المدير.</p>
        </section>
      </div>
    </>
  );
}
