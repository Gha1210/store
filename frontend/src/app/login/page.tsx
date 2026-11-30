"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit}>
        <h1>متجري · الإدارة</h1>
        <p className="muted">سجّل الدخول للمتابعة</p>
        <label>
          رقم الهاتف
          <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)}
                 inputMode="tel" autoComplete="username" dir="ltr" required />
        </label>
        <label>
          كلمة السر
          <input className="input" type="password" value={password}
                 onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" required />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn btn-primary" disabled={loading}>
          {loading ? "جارٍ الدخول..." : "دخول"}
        </button>
      </form>
    </div>
  );
}
