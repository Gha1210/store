"use client";

import Link from "next/link";
import { useState } from "react";
import { shopAuth } from "@/lib/shop-api";

/** Sign in / open an account. Accounts are optional: guests can order without one. */
export default function AuthForms({ next }: { next: string }) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [f, setF] = useState({ fullName: "", phone: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await shopAuth(tab, tab === "login" ? { phone: f.phone, password: f.password } : f);
      // a full load, so the header and every server page see the new cookie
      window.location.assign(next);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const switchTo = (t: "login" | "register") => { setTab(t); setError(""); };

  return (
    <div className="sh-narrow" style={{ maxWidth: 440 }}>
      <div className="sh-pagehead" style={{ textAlign: "center" }}>
        <h1>{tab === "login" ? "أهلاً بعودتك" : "حساب جديد"}</h1>
        <p>الحساب اختياري، ويحفظ طلباتك في مكان واحد.</p>
      </div>
      <div className="sh-tabs" role="tablist" aria-label="الدخول">
        <button role="tab" type="button" aria-selected={tab === "login"} onClick={() => switchTo("login")}>تسجيل الدخول</button>
        <button role="tab" type="button" aria-selected={tab === "register"} onClick={() => switchTo("register")}>حساب جديد</button>
      </div>
      <form className="sh-box sh-fields" onSubmit={submit}>
        {tab === "register" && (
          <label className="sh-field">الاسم
            <input className="sh-input" required maxLength={120} autoComplete="name" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
          </label>
        )}
        <label className="sh-field">رقم الهاتف
          <input className="sh-input" required maxLength={20} type="tel" inputMode="tel" dir="ltr" placeholder="07XXXXXXXX" autoComplete="tel"
                 value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </label>
        <label className="sh-field">كلمة السر {tab === "register" && <span className="hint">(8 أحرف على الأقل)</span>}
          <input className="sh-input" required minLength={tab === "register" ? 8 : undefined} maxLength={72} type="password" dir="ltr"
                 autoComplete={tab === "login" ? "current-password" : "new-password"}
                 value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </label>
        {error && <div className="sh-error" role="alert">{error}</div>}
        <button className="sh-btn" type="submit" disabled={busy}>
          {busy ? "لحظة..." : tab === "login" ? "دخول" : "إنشاء الحساب"}
        </button>
        {tab === "login" && <p className="sh-muted" style={{ margin: 0 }}>نسيتِ كلمة السر؟ راسلينا على واتساب من <Link href="/contact" className="sh-link">صفحة التواصل</Link>.</p>}
      </form>
      <p className="sh-muted" style={{ textAlign: "center" }}>
        بدك تعرفي حالة طلب؟ <Link href="/track" className="sh-link">تتبعيه بدون حساب</Link>
      </p>
    </div>
  );
}
