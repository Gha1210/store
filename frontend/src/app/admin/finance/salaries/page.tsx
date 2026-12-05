"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import type { Payroll } from "@/lib/types";
import { priceError, shortDate, toNum } from "@/lib/format";
import { ammanToday, num } from "@/lib/dashboard";
import Icon from "@/components/Icon";

/** "2026-12" -> "كانون الأول 2026". */
const monthName = (m: string) =>
  new Date(`${m}-15T12:00:00`).toLocaleDateString("ar-JO", { month: "long", year: "numeric", timeZone: "Asia/Amman" });

/** Each employee's salary for a month: pay it with one click (the amount can be changed first), or undo. */
export default function SalariesPage() {
  const [month, setMonth] = useState(() => ammanToday().slice(0, 7));
  const [data, setData] = useState<Payroll | null>(null);
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    let live = true;
    api<Payroll>(`admin/finance/salaries?month=${month}`)
      .then((p) => {
        if (!live) return;
        setData(p);
        setAmounts(Object.fromEntries(p.rows.map((r) => [r.employeeId, r.salary === null ? "" : String(r.salary)])));
      })
      .catch((e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [month, reload]);

  async function pay(employeeId: number, name: string) {
    const text = amounts[employeeId] ?? "";
    const bad = priceError("الراتب", text) || (toNum(text) === 0 && "الراتب يجب أن يكون أكبر من صفر");
    if (bad) { setMsg(""); setError(`${name}: ${bad}`); return; }
    if (!confirm(`صرف ${num(toNum(text)!)} د.أ لـ ${name} عن ${monthName(month)}؟ يُخصم المبلغ من الصندوق.`)) return;
    setBusy(true); setError(""); setMsg("");
    try {
      await api("admin/finance/salaries", { method: "POST", ...json({ employeeId, month, amount: toNum(text) }) });
      setMsg(`تم صرف راتب ${name}`);
      setReload((n) => n + 1);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function undo(entryId: number, name: string) {
    if (!confirm(`إلغاء صرف راتب ${name}؟ يرجع المبلغ إلى الصندوق.`)) return;
    setBusy(true); setError(""); setMsg("");
    try {
      await api(`admin/finance/entries/${entryId}/delete`, { method: "POST" });
      setMsg("تم إلغاء الصرف");
      setReload((n) => n + 1);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const shift = (n: number) => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الرواتب</h1>
          <div className="muted">الراتب الشهري يُحدَّد من صفحة كل موظف. الصرف يُخصم من الصندوق ومن صافي الربح.</div>
        </div>
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <div className="month-pick">
        <button className="btn btn-small" onClick={() => shift(-1)} aria-label="الشهر السابق">→</button>
        <input className="input" type="month" dir="ltr" value={month} max={ammanToday().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} />
        <button className="btn btn-small" onClick={() => shift(1)} aria-label="الشهر التالي" disabled={month >= ammanToday().slice(0, 7)}>←</button>
        <b>{/^\d{4}-\d{2}$/.test(month) && monthName(month)}</b>
      </div>

      {data && (
        <div className="ledger" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
          <div className="stat"><div className="stat-label">صُرف هذا الشهر</div><div className="stat-value">{num(data.totalPaid)}<small>د.أ</small></div></div>
          <div className="stat"><div className="stat-label">باقٍ للصرف</div><div className="stat-value">{num(data.totalDue)}<small>د.أ</small></div>
            <div className="stat-hint">حسب الراتب المسجّل لكل موظف لم يُصرف له</div></div>
        </div>
      )}

      <div className="card card-flush">
        {!data ? <div className="loading">جارٍ التحميل...</div> : data.rows.length === 0 ? (
          <div className="empty"><h2>لا يوجد موظفون</h2><p className="muted">أضف الموظفين ورواتبهم من صفحة الموظفين.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الموظف</th><th>الراتب الشهري</th><th>الحالة</th><th></th></tr></thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.employeeId} className="row">
                    <td className="full">
                      {r.deleted ? <b>{r.fullName}</b> : <Link href={`/admin/employees/${r.employeeId}`} className="name">{r.fullName}</Link>}
                      {r.deleted && <div className="sub muted">حساب محذوف</div>}
                      {!r.deleted && r.status !== "ACTIVE" && <div className="sub muted">موقوف</div>}
                    </td>
                    <td data-label="الراتب الشهري">
                      {r.salary === null ? <span className="muted">غير محدد</span> : <><span className="num">{num(r.salary)}</span> <small className="muted">د.أ</small></>}
                    </td>
                    <td data-label="الحالة">
                      {r.paid ? (
                        <>
                          <span className="pill pill-green">صُرف {num(r.paid.amount)} د.أ</span>
                          <div className="sub muted">{shortDate(r.paid.date)}{r.paid.note && ` · ${r.paid.note}`}</div>
                        </>
                      ) : <span className="pill pill-amber">لم يُصرف</span>}
                    </td>
                    <td className="push">
                      {r.paid ? (
                        <button className="btn btn-small btn-danger" disabled={busy} onClick={() => undo(r.paid!.id, r.fullName)}>إلغاء الصرف</button>
                      ) : !r.deleted && (
                        <div className="pay-cell">
                          <input className="input" value={amounts[r.employeeId] ?? ""} inputMode="decimal" dir="ltr" placeholder="0.00"
                                 aria-label={`مبلغ راتب ${r.fullName}`}
                                 onChange={(e) => setAmounts({ ...amounts, [r.employeeId]: e.target.value })} />
                          <button className="btn btn-small btn-primary" disabled={busy} onClick={() => pay(r.employeeId, r.fullName)}>صرف الراتب</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
