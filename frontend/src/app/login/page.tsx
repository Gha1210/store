"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "تعذر تسجيل الدخول");
        return;
      }
      router.push("/admin");
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login">
      <aside className="login-side">
        <div className="brand">
          <span className="brand-mark"><Icon name="hanger" size={20} /></span>
          <span>
            <div className="brand-name">متجري</div>
            <div className="brand-sub">لوحة الإدارة</div>
          </span>
        </div>
        <div className="login-pitch">
          <p>الطلبات والموديلات والجرد في مكان واحد.</p>
          <p>لفريق المتجر فقط.</p>
        </div>
      </aside>
      <div className="login-form-wrap">
        <form className="login-card" onSubmit={submit}>
          <div>
            <h1>تسجيل الدخول</h1>
            <p className="muted">ادخل برقم هاتفك وكلمة السر.</p>
          </div>
          <label>
            رقم الهاتف
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XXXXXXXX"
                   inputMode="tel" autoComplete="username" dir="ltr" required />
          </label>
          <label>
            كلمة السر
            <input className="input" type="password" value={password}
                   onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" required />
          </label>
          {error && <div className="error" role="alert">{error}</div>}
          <button className="btn btn-primary" disabled={loading}>
            {loading ? "جارٍ الدخول..." : "دخول"}
          </button>
        </form>
      </div>
    </div>
  );
}
