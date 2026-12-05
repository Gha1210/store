"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import { type CashEntry, type Employee, type Leave, WEEK, decisionLabels, decisionTone } from "@/lib/types";
import { dateOnly, dayRange, hhmm, money, priceError, shortDate, toNum } from "@/lib/format";
import Icon from "@/components/Icon";

type DayRow = { on: boolean; start: string; end: string };

function toRows(e: Employee): Record<number, DayRow> {
  const rows: Record<number, DayRow> = {};
  for (const w of WEEK) {
    const s = e.schedule.find((x) => x.weekday === w.day);
    rows[w.day] = s ? { on: true, start: hhmm(s.startTime), end: hhmm(s.endTime) } : { on: false, start: "10:00", end: "18:00" };
  }
  return rows;
}

export default function EmployeePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [e, setE] = useState<Employee | null>(null);
  const [leave, setLeave] = useState<Leave[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const [info, setInfo] = useState({ fullName: "", phone: "", hiredAt: "", salary: "", notes: "" });
  const [salaries, setSalaries] = useState<CashEntry[]>([]);
  const [password, setPassword] = useState("");
  const [days, setDays] = useState<Record<number, DayRow>>({});
  const [newLeave, setNewLeave] = useState({ fromDate: "", toDate: "", reason: "" });

  const show = useCallback((x: Employee) => {
    setE(x);
    setInfo({ fullName: x.fullName, phone: x.phone, hiredAt: x.hiredAt ?? "", salary: x.salary === null ? "" : String(x.salary), notes: x.notes ?? "" });
    setDays(toRows(x));
  }, []);

  const load = useCallback(async () => {
    show(await api<Employee>(`admin/employees/${id}`));
    setLeave(await api<Leave[]>(`admin/leave?employeeId=${id}`));
    setSalaries(await api<CashEntry[]>(`admin/finance/entries?kind=SALARY&employeeId=${id}`));
  }, [id, show]);

  useEffect(() => {
    let active = true;
    Promise.all([api<Employee>(`admin/employees/${id}`), api<Leave[]>(`admin/leave?employeeId=${id}`),
      api<CashEntry[]>(`admin/finance/entries?kind=SALARY&employeeId=${id}`)])
      .then(([x, l, p]) => { if (active) { show(x); setLeave(l); setSalaries(p); } })
      .catch((err) => { if (active) setError((err as Error).message); });
    return () => { active = false; };
  }, [id, show]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setError(""); setMsg(""); setBusy(true);
    try { await fn(); setMsg(ok); await load(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  if (!e) {
    return error ? (
      <>
        <Link href="/admin/employees" className="back"><Icon name="back" size={16} />الموظفون</Link>
        <div className="error" role="alert">{error}</div>
      </>
    ) : <div className="loading">جارٍ التحميل...</div>;
  }

  const saveInfo = () => {
    const bad = info.salary.trim() && priceError("الراتب", info.salary);
    if (bad) { setMsg(""); setError(bad); return; }
    run(() => api(`admin/employees/${id}`, {
      method: "PUT", ...json({ ...info, hiredAt: info.hiredAt || null, salary: toNum(info.salary) }),
    }), "تم حفظ البيانات");
  };

  const toggleBlock = () => {
    const blocking = e.status === "ACTIVE";
    if (blocking && !confirm("إيقاف الحساب يمنع الموظف من الدخول فوراً. متابعة؟")) return;
    run(() => api(`admin/employees/${id}/status`, { method: "POST", ...json({ status: blocking ? "BLOCKED" : "ACTIVE" }) }),
      blocking ? "تم إيقاف الحساب" : "تم تفعيل الحساب");
  };

  const resetPassword = () => {
    if (password.length < 8) { setMsg(""); setError("كلمة السر 8 أحرف على الأقل"); return; }
    run(async () => { await api(`admin/employees/${id}/password`, { method: "POST", ...json({ password }) }); setPassword(""); },
      "تم تغيير كلمة السر. أبلغ الموظف بها.");
  };

  async function remove() {
    if (!confirm(`حذف حساب ${e!.fullName}؟ لن يستطيع الدخول، وتبقى طلباته في السجل.`)) return;
    setBusy(true); setError("");
    try {
      await api(`admin/employees/${id}/delete`, { method: "POST" });
      router.push("/admin/employees");
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  const saveSchedule = () => {
    const shifts = WEEK.filter((w) => days[w.day]?.on)
      .map((w) => ({ weekday: w.day, startTime: days[w.day].start, endTime: days[w.day].end }));
    const bad = shifts.find((s) => !s.startTime || !s.endTime || s.endTime <= s.startTime);
    if (bad) {
      setMsg(""); setError(`وقت النهاية يجب أن يكون بعد البداية (${WEEK.find((w) => w.day === bad.weekday)!.label})`);
      return;
    }
    run(() => api(`admin/employees/${id}/schedule`, { method: "PUT", ...json({ shifts }) }), "تم حفظ الدوام");
  };

  const copyFirstDay = () => {
    const first = WEEK.map((w) => days[w.day]).find((d) => d.on);
    if (!first) return;
    setDays(Object.fromEntries(WEEK.map((w) => [w.day, days[w.day].on ? { ...days[w.day], start: first.start, end: first.end } : days[w.day]])));
  };

  const addLeave = () => {
    if (!newLeave.fromDate) { setMsg(""); setError("اختر تاريخ بداية الإجازة"); return; }
    const to = newLeave.toDate || newLeave.fromDate;
    run(async () => {
      await api(`admin/employees/${id}/leave`, { method: "POST", ...json({ ...newLeave, toDate: to }) });
      setNewLeave({ fromDate: "", toDate: "", reason: "" });
    }, "تم تسجيل الإجازة");
  };

  const removeLeave = (l: Leave) => {
    if (!confirm(`حذف إجازة ${dayRange(l.fromDate, l.toDate)}؟`)) return;
    run(() => api(`admin/leave/${l.id}/delete`, { method: "POST" }), "تم حذف الإجازة");
  };

  return (
    <>
      <div className="page-head">
        <div>
          <Link href="/admin/employees" className="back"><Icon name="back" size={16} />الموظفون</Link>
          <h1>{e.fullName}</h1>
          <div className="muted">
            <span className={e.status === "ACTIVE" ? "pill pill-green" : "pill pill-red"}>{e.status === "ACTIVE" ? "نشط" : "موقوف"}</span>
            {" · "}{e.ordersCreated} طلب أدخله{e.hiredAt && <> · منذ {dateOnly(e.hiredAt)}</>}
            {" · "}{e.salary === null ? "الراتب غير محدد" : <>الراتب <b>{money(e.salary)}</b> د.أ شهرياً</>}
          </div>
        </div>
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h2>البيانات</h2></div>
          <div className="form-grid two">
            <label className="field">الاسم<input className="input" value={info.fullName} onChange={(x) => setInfo({ ...info, fullName: x.target.value })} /></label>
            <label className="field">رقم الهاتف <span className="opt">(للدخول)</span><input className="input" value={info.phone} onChange={(x) => setInfo({ ...info, phone: x.target.value })} inputMode="tel" dir="ltr" /></label>
            <label className="field">تاريخ التعيين<input className="input" type="date" dir="ltr" value={info.hiredAt} onChange={(x) => setInfo({ ...info, hiredAt: x.target.value })} /></label>
            <label className="field">الراتب الشهري (د.أ)<input className="input" value={info.salary} onChange={(x) => setInfo({ ...info, salary: x.target.value })} inputMode="decimal" dir="ltr" placeholder="0.00" /></label>
            <label className="field wide">ملاحظات<input className="input" value={info.notes} onChange={(x) => setInfo({ ...info, notes: x.target.value })} /></label>
          </div>
          <div className="form-actions"><button className="btn btn-primary" disabled={busy} onClick={saveInfo}>حفظ البيانات</button></div>
        </section>

        <section className="card">
          <div className="card-head"><h2>الحساب</h2></div>
          <label className="field">كلمة سر جديدة <span className="opt">(8 أحرف على الأقل)</span>
            <input className="input" value={password} onChange={(x) => setPassword(x.target.value)} dir="ltr" autoComplete="new-password" />
          </label>
          <div className="form-actions">
            <button className="btn" disabled={busy || !password} onClick={resetPassword}>تغيير كلمة السر</button>
          </div>
          <div className="form-actions">
            <button className={e.status === "ACTIVE" ? "btn btn-danger" : "btn btn-primary"} disabled={busy} onClick={toggleBlock}>
              {e.status === "ACTIVE" ? "إيقاف الحساب" : "تفعيل الحساب"}
            </button>
            <button className="btn btn-danger" disabled={busy} onClick={remove}>حذف الموظف</button>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>الدوام الأسبوعي</h2>
          <button className="btn btn-small" onClick={copyFirstDay} title="نفس ساعات أول يوم دوام لكل الأيام المختارة">نسخ أول يوم للباقي</button>
        </div>
        <p className="section-note">الأيام غير المختارة عطلة. يرى الموظف دوامه في صفحته.</p>
        <div className="week-grid">
          {WEEK.map((w) => {
            const d = days[w.day];
            if (!d) return null;
            return (
              <div key={w.day} className={d.on ? "week-row on" : "week-row"}>
                <label className="check">
                  <input type="checkbox" checked={d.on} onChange={(x) => setDays({ ...days, [w.day]: { ...d, on: x.target.checked } })} />
                  {w.label}
                </label>
                {d.on ? (
                  <span className="week-times" dir="ltr">
                    <input className="input" type="time" value={d.start} aria-label={`بداية ${w.label}`}
                           onChange={(x) => setDays({ ...days, [w.day]: { ...d, start: x.target.value } })} />
                    <span>–</span>
                    <input className="input" type="time" value={d.end} aria-label={`نهاية ${w.label}`}
                           onChange={(x) => setDays({ ...days, [w.day]: { ...d, end: x.target.value } })} />
                  </span>
                ) : <span className="muted">عطلة</span>}
              </div>
            );
          })}
        </div>
        <div className="form-actions"><button className="btn btn-primary" disabled={busy} onClick={saveSchedule}>حفظ الدوام</button></div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>الرواتب المصروفة</h2>
          <Link href="/admin/finance/salaries" className="link">صرف الرواتب</Link>
        </div>
        {salaries.length === 0 ? <p className="muted">لم يُصرف أي راتب بعد.</p> : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>عن شهر</th><th>المبلغ</th><th>تاريخ الصرف</th><th>ملاحظة</th></tr></thead>
              <tbody>
                {salaries.map((p) => (
                  <tr key={p.id} className="row">
                    <td className="full"><b>{p.salaryMonth && new Date(`${p.salaryMonth}T12:00:00`).toLocaleDateString("ar-JO", { month: "long", year: "numeric" })}</b></td>
                    <td data-label="المبلغ"><span className="num">{money(p.amount)}</span> <small className="muted">د.أ</small></td>
                    <td data-label="تاريخ الصرف">{shortDate(p.date)}</td>
                    <td data-label="ملاحظة">{p.note ?? <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2>الإجازات</h2></div>
        <div className="form-grid">
          <label className="field">من<input className="input" type="date" dir="ltr" value={newLeave.fromDate} onChange={(x) => setNewLeave({ ...newLeave, fromDate: x.target.value })} /></label>
          <label className="field">إلى <span className="opt">(فارغ = يوم واحد)</span><input className="input" type="date" dir="ltr" min={newLeave.fromDate} value={newLeave.toDate} onChange={(x) => setNewLeave({ ...newLeave, toDate: x.target.value })} /></label>
          <label className="field">السبب <span className="opt">(اختياري)</span><input className="input" value={newLeave.reason} onChange={(x) => setNewLeave({ ...newLeave, reason: x.target.value })} /></label>
        </div>
        <div className="form-actions"><button className="btn" disabled={busy} onClick={addLeave}>تسجيل إجازة</button></div>

        {leave.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 16 }}>
            <table className="table stack">
              <thead><tr><th>الأيام</th><th>السبب</th><th>الحالة</th><th></th></tr></thead>
              <tbody>
                {leave.map((l) => (
                  <tr key={l.id} className="row">
                    <td className="full"><b>{dayRange(l.fromDate, l.toDate)}</b> <span className="muted">· {l.days} {l.days === 1 ? "يوم" : "أيام"}</span></td>
                    <td data-label="السبب">{l.reason ?? <span className="muted">—</span>}{l.decisionNote && <div className="sub muted">{l.decisionNote}</div>}</td>
                    <td><span className={`pill ${decisionTone[l.status]}`}>{decisionLabels[l.status]}</span></td>
                    <td className="push"><button className="btn btn-small btn-danger" disabled={busy} onClick={() => removeLeave(l)}>حذف</button></td>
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
