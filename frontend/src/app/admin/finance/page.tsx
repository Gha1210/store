"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import { type CashMovement, type FinanceSummary, cashKindLabels } from "@/lib/types";
import { priceError, shortDate, toNum } from "@/lib/format";
import { ammanToday, num } from "@/lib/dashboard";
import RangeBar, { useRange } from "@/components/RangeBar";
import Icon from "@/components/Icon";

type ManualKind = "OPENING" | "DEPOSIT" | "WITHDRAWAL";
const formTitles: Record<ManualKind, string> = { OPENING: "الرصيد الافتتاحي", DEPOSIT: "إيداع في الصندوق", WITHDRAWAL: "سحب من الصندوق" };
const formNotes: Record<ManualKind, string> = {
  OPENING: "المبلغ الذي كان في الصندوق يوم بدأت استخدام النظام. يُسجَّل مرة واحدة.",
  DEPOSIT: "مال أُضيف للصندوق من خارج المبيعات، مثل رأس مال إضافي.",
  WITHDRAWAL: "مال أُخذ من الصندوق لغير المصاريف والرواتب، مثل سحب أرباح.",
};

/** Where a statement line takes you for details. */
function linkFor(m: CashMovement): string | null {
  if (m.orderId) return `/admin/orders/${m.orderId}`;
  if (m.campaignId) return "/admin/ads";
  if (m.type === "PURCHASE" && m.productId) return `/admin/products/${m.productId}`;
  if (m.type === "SALARY" && m.employeeId) return `/admin/employees/${m.employeeId}`;
  if (m.type === "EXPENSE") return "/admin/finance/expenses";
  return null;
}

export default function CashBoxPage() {
  const period = useRange("month");
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [lines, setLines] = useState<CashMovement[] | null>(null);
  const [doneKey, setDoneKey] = useState("");
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState<{ kind: ManualKind; amount: string; date: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const key = period.key;
  useEffect(() => {
    if (!key) return;
    const [f, t] = key.split("_");
    let live = true;
    Promise.all([
      api<FinanceSummary>(`admin/finance/summary?from=${f}&to=${t}`),
      api<CashMovement[]>(`admin/finance/movements?from=${f}&to=${t}`),
    ]).then(([s, l]) => { if (live) { setSummary(s); setLines(l); setError(""); } })
      .catch((e) => { if (live) setError((e as Error).message); })
      .finally(() => { if (live) setDoneKey(`${key}#${reload}`); });
    return () => { live = false; };
  }, [key, reload]);
  const loading = Boolean(key) && doneKey !== `${key}#${reload}`;

  const open = (kind: ManualKind) => { setMsg(""); setError(""); setForm({ kind, amount: "", date: ammanToday(), note: "" }); };

  async function save() {
    if (!form) return;
    const bad = priceError("المبلغ", form.amount) || (toNum(form.amount) === 0 && "المبلغ يجب أن يكون أكبر من صفر");
    if (bad) { setError(bad); return; }
    setBusy(true); setError("");
    try {
      await api("admin/finance/entries", { method: "POST", ...json({ ...form, amount: toNum(form.amount) }) });
      setMsg(`تم تسجيل ${cashKindLabels[form.kind]}`);
      setForm(null);
      setReload((n) => n + 1);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function remove(m: CashMovement) {
    if (!m.entryId || !confirm(`حذف «${m.title}» بمبلغ ${num(Math.abs(m.amount))} د.أ؟`)) return;
    setError(""); setMsg("");
    try {
      await api(`admin/finance/entries/${m.entryId}/delete`, { method: "POST" });
      setMsg("تم حذف الحركة"); setReload((n) => n + 1);
    } catch (e) { setError((e as Error).message); }
  }

  const f = summary?.period;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الصندوق</h1>
          <div className="muted">كل دينار يدخل أو يخرج من المحل</div>
        </div>
        {key && (
          <a className="btn" download title="حركات المدة المختارة، في ملف يفتح في Excel"
             href={`/api/proxy/admin/export/cash?from=${key.split("_")[0]}&to=${key.split("_")[1]}`}>تصدير Excel</a>
        )}
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      {summary && (
        <section className={summary.balance < 0 ? "balance-card neg" : "balance-card"}>
          <div>
            <div className="label">الرصيد الآن</div>
            <div className="value" dir="ltr">{num(summary.balance)}<small>د.أ</small></div>
            <div className="hint">يدخل: الطلبات المسلّمة والإيداعات. يخرج: البضاعة والإعلانات والرواتب والمصاريف والسحوبات.</div>
          </div>
          <div className="balance-actions">
            <button className="btn" onClick={() => open("DEPOSIT")}><Icon name="plus" size={16} />إيداع</button>
            <button className="btn" onClick={() => open("WITHDRAWAL")}>سحب</button>
            <button className="btn" onClick={() => open("OPENING")}>رصيد افتتاحي</button>
          </div>
        </section>
      )}

      {form && (
        <section className="card">
          <div className="card-head"><h2>{formTitles[form.kind]}</h2></div>
          <p className="section-note">{formNotes[form.kind]}</p>
          <div className="form-grid">
            <label className="field">المبلغ (د.أ)<input className="input" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} inputMode="decimal" dir="ltr" placeholder="0.00" autoFocus /></label>
            <label className="field">التاريخ<input className="input" type="date" dir="ltr" max={ammanToday()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
            <label className="field">ملاحظة <span className="opt">(اختياري)</span><input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" disabled={busy} onClick={save}>حفظ</button>
            <button className="btn" onClick={() => { setForm(null); setError(""); }}>إلغاء</button>
          </div>
        </section>
      )}

      <RangeBar r={period} presets={["today", "7", "30", "month", "custom"]} busy={loading && Boolean(summary)} />

      {!f ? (!error && <div className="card"><div className="loading">جارٍ التحميل...</div></div>) : (
        <div className={loading ? "dash dash-busy" : "dash"}>
          <section className="card">
            <div className="card-head"><h2>حركة المدة</h2></div>
            <div className="flow">
              <div className="flow-in">
                <h3>الداخل {num(f.totalIn)} د.أ</h3>
                <dl className="calc">
                  <Row label="الطلبات" hint={`${f.settledOrders} طلب مُسلَّم أو مرتجع، بعد تكلفة المندوب`} v={f.ordersIn} />
                  <Row label="إيداعات" v={f.deposits} />
                  {f.opening > 0 && <Row label="رصيد افتتاحي" v={f.opening} />}
                </dl>
              </div>
              <div className="flow-out">
                <h3>الخارج {num(f.totalOut)} د.أ</h3>
                <dl className="calc">
                  <Row label="شراء بضاعة" v={f.purchases} href="/admin/finance/purchases" />
                  <Row label="الإعلانات" hint="حسب أيام كل حملة" v={f.ads} href="/admin/ads" />
                  <Row label="الرواتب" v={f.salaries} href="/admin/finance/salaries" />
                  <Row label="المصاريف" v={f.expenses} href="/admin/finance/expenses" />
                  <Row label="سحوبات" v={f.withdrawals} />
                </dl>
              </div>
            </div>
            <div className="flow-net">
              <span>صافي المدة</span>
              <span dir="ltr" className={f.net < 0 ? "neg" : undefined}>{num(f.net)} د.أ</span>
            </div>
            {f.missingDeliveryCost > 0 && (
              <p className="notice calc-warn">{f.missingDeliveryCost} طلب بلا تكلفة مندوب مسجّلة، فالداخل أعلى من الحقيقي حتى تُدخلها.</p>
            )}
          </section>

          <section className="card card-flush">
            <div className="card-head" style={{ padding: "18px 20px 0" }}><h2>كشف الحركات</h2><span className="muted">{lines?.length ?? 0} حركة</span></div>
            {!lines || lines.length === 0 ? (
              <div className="empty"><p className="muted">لا حركات في هذه المدة.</p></div>
            ) : (
              <div className="table-wrap">
                <table className="table stack">
                  <thead><tr><th>التاريخ</th><th>الحركة</th><th>النوع</th><th>المبلغ</th><th></th></tr></thead>
                  <tbody>
                    {lines.map((m, i) => {
                      const href = linkFor(m);
                      return (
                        <tr key={`${m.type}-${m.entryId ?? m.orderId ?? m.campaignId}-${i}`} className="row">
                          <td data-label="التاريخ">{shortDate(m.date)}</td>
                          <td className="full">
                            {href ? <Link href={href}><b>{m.title}</b></Link> : <b>{m.title}</b>}
                            {m.detail && <div className="sub muted">{m.detail}</div>}
                          </td>
                          <td data-label="النوع"><span className="pill pill-gray">{cashKindLabels[m.type]}</span></td>
                          <td data-label="المبلغ"><span dir="ltr" className={m.amount < 0 ? "amt out" : "amt in"}>{m.amount < 0 ? "−" : "+"}{num(Math.abs(m.amount))}</span></td>
                          <td className="push">
                            {m.entryId && ["OPENING", "DEPOSIT", "WITHDRAWAL"].includes(m.type) && (
                              <button className="btn btn-small btn-danger" onClick={() => remove(m)}>حذف</button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function Row({ label, hint, v, href }: { label: string; hint?: string; v: number; href?: string }) {
  return (
    <div className="calc-row">
      <dt>{href ? <Link href={href}>{label}</Link> : label}{hint && <small>{hint}</small>}</dt>
      <dd dir="ltr">{num(v)}<small>د.أ</small></dd>
    </div>
  );
}
