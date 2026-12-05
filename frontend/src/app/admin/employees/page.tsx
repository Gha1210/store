"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import { type Employee, WEEK } from "@/lib/types";
import { dayRange, money, priceError, shiftRange, toNum } from "@/lib/format";
import { ammanToday } from "@/lib/dashboard";
import Icon from "@/components/Icon";

const empty = { fullName: "", phone: "", password: "", hiredAt: "", salary: "", notes: "" };

/** Today in Amman as a Date.getDay() number (0 = Sunday). */
const ammanWeekday = () =>
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Amman", weekday: "short" }).format(new Date()));

export default function EmployeesPage() {
  const [list, setList] = useState<Employee[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try { setList(await api<Employee[]>("admin/employees")); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  async function create() {
    setError("");
    if (!form.fullName.trim() || !form.phone.trim()) { setError("الاسم ورقم الهاتف مطلوبان"); return; }
    if (form.password.length < 8) { setError("كلمة السر 8 أحرف على الأقل"); return; }
    const salaryBad = form.salary.trim() && priceError("الراتب", form.salary);
    if (salaryBad) { setError(salaryBad); return; }
    setBusy(true);
    try {
      await api("admin/employees", { method: "POST", ...json({ ...form, hiredAt: form.hiredAt || null, salary: toNum(form.salary) }) });
      setForm(empty); setAdding(false); await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const today = ammanWeekday();
  const todayIso = ammanToday();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الموظفون والدوام</h1>
          {list && <div className="muted">{list.length} موظف</div>}
        </div>
        {!adding && (
          <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" size={18} />موظف جديد</button>
        )}
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}

      {adding && (
        <section className="card">
          <div className="card-head"><h2>موظف جديد</h2></div>
          <p className="section-note">يدخل الموظف برقم هاتفه وكلمة السر هذه، ويستطيع تغييرها لاحقاً. لا يرى أسعار الجملة ولا الأرباح.</p>
          <div className="form-grid">
            <label className="field">الاسم<input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} autoComplete="off" /></label>
            <label className="field">رقم الهاتف<input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" dir="ltr" placeholder="07XXXXXXXX" autoComplete="off" /></label>
            <label className="field">كلمة السر <span className="opt">(8 أحرف على الأقل)</span><input className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} dir="ltr" autoComplete="new-password" /></label>
            <label className="field">تاريخ التعيين <span className="opt">(اختياري)</span><input className="input" type="date" dir="ltr" value={form.hiredAt} onChange={(e) => setForm({ ...form, hiredAt: e.target.value })} /></label>
            <label className="field">الراتب الشهري (د.أ) <span className="opt">(اختياري)</span><input className="input" value={form.salary} onChange={(e) => setForm({ ...form, salary: e.target.value })} inputMode="decimal" dir="ltr" placeholder="0.00" /></label>
            <label className="field wide">ملاحظات <span className="opt">(اختياري)</span><input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" disabled={busy} onClick={create}>إنشاء الحساب</button>
            <button className="btn" onClick={() => { setAdding(false); setForm(empty); setError(""); }}>إلغاء</button>
          </div>
        </section>
      )}

      <div className="card card-flush">
        {!list ? <div className="loading">جارٍ التحميل...</div> : list.length === 0 ? (
          <div className="empty">
            <h2>لا يوجد موظفون بعد</h2>
            <p className="muted">أضف حساباً لكل موظفة تُدخل طلبات فيسبوك وإنستغرام.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الموظف</th><th>دوام اليوم</th><th>أيام الدوام</th><th>الراتب</th><th>الطلبات</th><th>الحالة</th></tr></thead>
              <tbody>
                {list.map((e) => {
                  const shift = e.schedule.find((s) => s.weekday === today);
                  const onLeave = e.currentLeave && e.currentLeave.fromDate <= todayIso;
                  return (
                    <tr key={e.id} className="row">
                      <td className="full">
                        <Link href={`/admin/employees/${e.id}`} className="name">{e.fullName}</Link>
                        <div className="sub muted" dir="ltr" style={{ textAlign: "right" }}>{e.phone}</div>
                      </td>
                      <td data-label="دوام اليوم">
                        {onLeave ? <span className="pill pill-plum">إجازة</span>
                          : shift ? <span className="nowrap">{shiftRange(shift.startTime, shift.endTime)}</span>
                          : <span className="muted">عطلة</span>}
                      </td>
                      <td data-label="أيام الدوام">
                        {e.schedule.length === 0 ? <span className="muted">لم يُحدد</span> : (
                          <span className="week-dots" aria-label={`${e.schedule.length} أيام`}>
                            {WEEK.map((w) => (
                              <i key={w.day} title={w.label} className={e.schedule.some((s) => s.weekday === w.day) ? "on" : ""}>
                                {w.label.replace("ال", "").slice(0, 1)}
                              </i>
                            ))}
                          </span>
                        )}
                        {e.currentLeave && !onLeave && (
                          <div className="sub muted">إجازة قادمة: {dayRange(e.currentLeave.fromDate, e.currentLeave.toDate)}</div>
                        )}
                      </td>
                      <td data-label="الراتب">{e.salary === null ? <span className="muted">—</span> : <><span className="num">{money(e.salary)}</span> <small className="muted">د.أ</small></>}</td>
                      <td data-label="الطلبات">{e.ordersCreated}</td>
                      <td className="push">
                        <span className={e.status === "ACTIVE" ? "pill pill-green" : "pill pill-red"}>
                          {e.status === "ACTIVE" ? "نشط" : "موقوف"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
