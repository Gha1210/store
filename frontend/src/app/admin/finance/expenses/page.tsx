"use client";

import { useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import { type CashEntry, EXPENSE_CATEGORIES } from "@/lib/types";
import { priceError, shortDate, toNum } from "@/lib/format";
import { ammanToday, num } from "@/lib/dashboard";
import RangeBar, { useRange } from "@/components/RangeBar";
import Icon from "@/components/Icon";

type Form = { category: string; amount: string; date: string; note: string };
const blank = (): Form => ({ category: "", amount: "", date: ammanToday(), note: "" });

/** Running costs that are not stock, ads or salaries: rent, packaging, transport... */
export default function ExpensesPage() {
  const period = useRange("month");
  const [list, setList] = useState<CashEntry[] | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const key = period.key;
  useEffect(() => {
    if (!key) return;
    const [f, t] = key.split("_");
    let live = true;
    api<CashEntry[]>(`admin/finance/entries?kind=EXPENSE&from=${f}&to=${t}`)
      .then((l) => { if (live) setList(l); })
      .catch((e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [key, reload]);

  const open = (e?: CashEntry) => {
    setError(""); setMsg("");
    setEditing(e ? e.id : "new");
    setForm(e ? { category: e.category ?? "", amount: String(e.amount), date: e.date, note: e.note ?? "" } : blank());
  };

  async function save() {
    const bad = (!form.category.trim() && "اختر نوع المصروف") || priceError("المبلغ", form.amount)
      || (toNum(form.amount) === 0 && "المبلغ يجب أن يكون أكبر من صفر");
    if (bad) { setError(bad); return; }
    setBusy(true); setError("");
    try {
      const body = json({ kind: "EXPENSE", ...form, amount: toNum(form.amount) });
      if (editing === "new") await api("admin/finance/entries", { method: "POST", ...body });
      else await api(`admin/finance/entries/${editing}`, { method: "PUT", ...body });
      setMsg(editing === "new" ? "تم تسجيل المصروف" : "تم حفظ المصروف");
      setEditing(null);
      setReload((n) => n + 1);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function remove(e: CashEntry) {
    if (!confirm(`حذف مصروف «${e.category}» بمبلغ ${num(e.amount)} د.أ؟`)) return;
    setError(""); setMsg("");
    try { await api(`admin/finance/entries/${e.id}/delete`, { method: "POST" }); setMsg("تم حذف المصروف"); setReload((n) => n + 1); }
    catch (err) { setError((err as Error).message); }
  }

  const total = list?.reduce((s, e) => s + e.amount, 0) ?? 0;
  const byCategory = Object.entries((list ?? []).reduce<Record<string, number>>((acc, e) => {
    acc[e.category ?? "—"] = (acc[e.category ?? "—"] ?? 0) + e.amount;
    return acc;
  }, {})).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...byCategory.map(([, v]) => v));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>المصاريف</h1>
          <div className="muted">إيجار، تغليف، مواصلات وغيرها. تُخصم من الصندوق ومن صافي الربح.</div>
        </div>
        {editing === null && <button className="btn btn-primary" onClick={() => open()}><Icon name="plus" size={18} />مصروف جديد</button>}
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      {editing !== null && (
        <section className="card">
          <div className="card-head"><h2>{editing === "new" ? "مصروف جديد" : "تعديل المصروف"}</h2></div>
          <div className="form-grid">
            <label className="field">النوع
              <input className="input" list="expense-kinds" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="اختر أو اكتب" maxLength={40} autoFocus />
              <datalist id="expense-kinds">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <label className="field">المبلغ (د.أ)<input className="input" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} inputMode="decimal" dir="ltr" placeholder="0.00" /></label>
            <label className="field">التاريخ<input className="input" type="date" dir="ltr" max={ammanToday()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
            <label className="field wide">ملاحظة <span className="opt">(اختياري)</span><input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" disabled={busy} onClick={save}>حفظ</button>
            <button className="btn" onClick={() => { setEditing(null); setError(""); }}>إلغاء</button>
          </div>
        </section>
      )}

      <RangeBar r={period} presets={["month", "30", "custom"]} />

      {byCategory.length > 0 && (
        <section className="card">
          <div className="card-head"><h2>حسب النوع</h2><span className="muted">المجموع {num(total)} د.أ</span></div>
          {byCategory.map(([c, v]) => (
            <div className="bar-row" key={c} title={`${c}: ${num(v)} د.أ`}>
              <span className="bar-name">{c}</span>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${(v / max) * 100}%` }} /></div>
              <b dir="ltr">{num(v)}</b>
            </div>
          ))}
        </section>
      )}

      <div className="card card-flush">
        {!list ? <div className="loading">جارٍ التحميل...</div> : list.length === 0 ? (
          <div className="empty">
            <h2>لا مصاريف في هذه المدة</h2>
            <p className="muted">سجّل كل مصروف يُدفع من الصندوق ليظهر الربح الحقيقي.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th>ملاحظة</th><th></th></tr></thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id} className="row">
                    <td data-label="التاريخ">{shortDate(e.date)}</td>
                    <td className="full"><b>{e.category}</b></td>
                    <td data-label="المبلغ"><span className="amt out" dir="ltr">{num(e.amount)}</span> <small className="muted">د.أ</small></td>
                    <td data-label="ملاحظة">{e.note ?? <span className="muted">—</span>}</td>
                    <td className="push">
                      <div className="row-actions">
                        <button className="btn btn-small" onClick={() => open(e)}>تعديل</button>
                        <button className="btn btn-small btn-danger" onClick={() => remove(e)}>حذف</button>
                      </div>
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
