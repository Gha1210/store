"use client";

import { useCallback, useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import { type Leave, type StaffHome, WEEK, decisionLabels, decisionTone } from "@/lib/types";
import { dayRange, shiftRange } from "@/lib/format";
import { ammanToday } from "@/lib/dashboard";
import Icon from "@/components/Icon";

/** The employee's week (set by the admin) and their leave requests. */
export default function MyLeavePage() {
  const [home, setHome] = useState<StaffHome | null>(null);
  const [leave, setLeave] = useState<Leave[] | null>(null);
  const [form, setForm] = useState({ fromDate: "", toDate: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const fetchAll = () => Promise.all([api<StaffHome>("staff/home"), api<Leave[]>("staff/leave")]);
  const load = useCallback(async () => {
    const [h, l] = await fetchAll();
    setHome(h); setLeave(l);
  }, []);

  useEffect(() => {
    let active = true;
    fetchAll()
      .then(([h, l]) => { if (active) { setHome(h); setLeave(l); } })
      .catch((e) => { if (active) setError((e as Error).message); });
    return () => { active = false; };
  }, []);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setError(""); setMsg("");
    try { await fn(); await load(); setMsg(ok); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const request = () => {
    if (!form.fromDate) { setMsg(""); setError("اختر تاريخ بداية الإجازة"); return; }
    run(async () => {
      await api("staff/leave", { method: "POST", ...json({ ...form, toDate: form.toDate || form.fromDate }) });
      setForm({ fromDate: "", toDate: "", reason: "" });
    }, "تم إرسال طلب الإجازة للمدير");
  };

  const withdraw = (l: Leave) => {
    if (!confirm(`سحب طلب الإجازة (${dayRange(l.fromDate, l.toDate)})؟`)) return;
    run(() => api(`staff/leave/${l.id}/cancel`, { method: "POST" }), "تم سحب الطلب");
  };

  const today = ammanToday();
  const shifts = new Map(home?.schedule.map((s) => [s.weekday, s]) ?? []);

  return (
    <>
      <div className="page-head"><h1>دوامي وإجازاتي</h1></div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h2>طلب إجازة</h2></div>
          <p className="section-note">يصل الطلب للمدير، وتظهر الموافقة أو الرفض هنا.</p>
          <div className="form-grid">
            <label className="field">من<input className="input" type="date" dir="ltr" min={today} value={form.fromDate} onChange={(e) => setForm({ ...form, fromDate: e.target.value })} /></label>
            <label className="field">إلى <span className="opt">(فارغ = يوم واحد)</span><input className="input" type="date" dir="ltr" min={form.fromDate || today} value={form.toDate} onChange={(e) => setForm({ ...form, toDate: e.target.value })} /></label>
            <label className="field wide">السبب <span className="opt">(اختياري)</span><input className="input" maxLength={500} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
          </div>
          <div className="form-actions"><button className="btn btn-primary" disabled={busy} onClick={request}>إرسال الطلب</button></div>
        </section>

        <section className="card">
          <div className="card-head"><h2>دوام الأسبوع</h2></div>
          {!home ? <div className="loading">جارٍ التحميل...</div> : home.schedule.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>لم يحدد المدير دوامك بعد.</p>
          ) : (
            <ul className="week-view">
              {WEEK.map((w) => {
                const s = shifts.get(w.day);
                return (
                  <li key={w.day} className={[w.day === home.todayWeekday ? "today" : "", s ? "" : "off"].join(" ")}>
                    <span>{w.label}{w.day === home.todayWeekday && <span className="muted"> (اليوم)</span>}</span>
                    {s ? <b className="nowrap">{shiftRange(s.startTime, s.endTime)}</b> : <span>عطلة</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2>إجازاتي</h2></div>
        {!leave ? <div className="loading">جارٍ التحميل...</div> : leave.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>لا توجد إجازات بعد.</p>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الأيام</th><th>السبب</th><th>الحالة</th><th></th></tr></thead>
              <tbody>
                {leave.map((l) => (
                  <tr key={l.id} className="row">
                    <td className="full"><b>{dayRange(l.fromDate, l.toDate)}</b> <span className="muted">· {l.days} {l.days === 1 ? "يوم" : "أيام"}</span></td>
                    <td data-label="السبب">{l.reason ?? <span className="muted">—</span>}{l.decisionNote && <div className="sub muted">رد المدير: {l.decisionNote}</div>}</td>
                    <td><span className={`pill ${decisionTone[l.status]}`}>{decisionLabels[l.status]}</span></td>
                    <td className="push">
                      {l.status === "PENDING" && <button className="btn btn-small" disabled={busy} onClick={() => withdraw(l)}>سحب الطلب</button>}
                    </td>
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
