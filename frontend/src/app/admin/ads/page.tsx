"use client";

import { useCallback, useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import { type BudgetType, type Campaign, type Platform, platformLabels } from "@/lib/types";
import { dayRange, money, priceError, shortDate, toNum } from "@/lib/format";
import { ammanToday } from "@/lib/dashboard";
import Icon from "@/components/Icon";

type Form = {
  platform: Platform; name: string; budgetType: BudgetType; startDate: string; endDate: string; cost: string; dailyBudget: string;
  messagesCount: string; commentsCount: string;
};
const blank = (): Form => ({
  platform: "INSTAGRAM", name: "", budgetType: "DAILY", startDate: ammanToday(), endDate: "", cost: "", dailyBudget: "",
  messagesCount: "", commentsCount: "",
});

/** Days from start to end, both included. */
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;

export default function AdsPage() {
  const [list, setList] = useState<Campaign[] | null>(null);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try { setList(await api<Campaign[]>("admin/campaigns")); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const open = (c?: Campaign) => {
    setError(""); setMsg("");
    setEditing(c ? c.id : "new");
    setForm(c ? {
      platform: c.platform, name: c.name, budgetType: c.budgetType, startDate: c.startDate, endDate: c.endDate ?? "",
      cost: c.budgetType === "TOTAL" && c.totalCost !== null ? String(c.totalCost) : "",
      dailyBudget: c.dailyBudget === null ? "" : String(c.dailyBudget),
      messagesCount: String(c.messagesCount || ""), commentsCount: String(c.commentsCount || ""),
    } : blank());
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  async function save() {
    setError(""); setMsg("");
    const daily = form.budgetType === "DAILY";
    const bad = (!form.name.trim() && "أدخل اسم الحملة") || (!form.startDate && "اختر تاريخ البداية")
      || (daily ? priceError("الميزانية اليومية", form.dailyBudget) : priceError("ميزانية الحملة", form.cost))
      || (!daily && !form.endDate && "ميزانية الحملة كاملة تحتاج تاريخ نهاية")
      || (form.endDate && form.endDate < form.startDate && "تاريخ النهاية قبل البداية");
    if (bad) { setError(bad); return; }
    const count = (t: string) => { const n = toNum(t); return n === null ? 0 : n; };
    const m = count(form.messagesCount), k = count(form.commentsCount);
    if (!Number.isInteger(m) || m < 0 || !Number.isInteger(k) || k < 0) { setError("عدد الرسائل والتعليقات أرقام صحيحة"); return; }
    setBusy(true);
    try {
      const body = json({
        ...form, endDate: form.endDate || null, messagesCount: m, commentsCount: k,
        cost: daily ? null : toNum(form.cost), dailyBudget: daily ? toNum(form.dailyBudget) : null,
      });
      if (editing === "new") await api("admin/campaigns", { method: "POST", ...body });
      else await api(`admin/campaigns/${editing}`, { method: "PUT", ...body });
      setMsg(editing === "new" ? "تمت إضافة الحملة" : "تم حفظ الحملة");
      setEditing(null);
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function remove(c: Campaign) {
    if (!confirm(`حذف حملة «${c.name}»؟`)) return;
    setError(""); setMsg("");
    try { await api(`admin/campaigns/${c.id}/delete`, { method: "POST" }); setMsg("تم حذف الحملة"); await load(); }
    catch (e) { setError((e as Error).message); }
  }

  const today = ammanToday();
  const total = list?.reduce((s, c) => s + c.spentToDate, 0) ?? 0;
  const dailyN = toNum(form.dailyBudget);
  const preview = form.budgetType === "DAILY" && dailyN !== null && !Number.isNaN(dailyN) && form.endDate && form.endDate >= form.startDate
    ? `${daysBetween(form.startDate, form.endDate)} يوم × ${money(dailyN)} = ${money(daysBetween(form.startDate, form.endDate) * dailyN)} د.أ`
    : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الإعلانات</h1>
          {list && <div className="muted">{list.length} حملة · صُرف حتى اليوم {money(total)} د.أ</div>}
        </div>
        {editing === null && <button className="btn btn-primary" onClick={() => open()}><Icon name="plus" size={18} />حملة جديدة</button>}
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      {editing !== null && (
        <section className="card">
          <div className="card-head"><h2>{editing === "new" ? "حملة جديدة" : "تعديل الحملة"}</h2></div>
          <div className="segmented" role="group" aria-label="نوع الميزانية" style={{ marginBottom: 14 }}>
            <button type="button" className={form.budgetType === "DAILY" ? "seg seg-on" : "seg"} aria-pressed={form.budgetType === "DAILY"}
                    onClick={() => setForm({ ...form, budgetType: "DAILY" })}>ميزانية يومية</button>
            <button type="button" className={form.budgetType === "TOTAL" ? "seg seg-on" : "seg"} aria-pressed={form.budgetType === "TOTAL"}
                    onClick={() => setForm({ ...form, budgetType: "TOTAL" })}>ميزانية الحملة كاملة</button>
          </div>
          <p className="section-note" style={{ marginTop: 0 }}>
            {form.budgetType === "DAILY"
              ? "مثل ميتا: نفس المبلغ يُصرف كل يوم تعمل فيه الحملة. اترك تاريخ النهاية فارغاً إذا كانت مستمرة، وأضفه عند إيقافها."
              : "مبلغ واحد للحملة كلها، يتوزع بالتساوي على أيامها. يحتاج تاريخ بداية ونهاية."}
            {" "}يُخصم من الصندوق يوماً بيوم حتى اليوم.
          </p>
          <div className="form-grid">
            <label className="field">المنصة
              <select className="input" value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value as Platform })}>
                <option value="INSTAGRAM">إنستغرام</option><option value="FACEBOOK">فيسبوك</option>
              </select>
            </label>
            <label className="field" style={{ gridColumn: "span 2" }}>اسم الحملة<input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثلاً: تخفيضات الشتاء" /></label>
            {form.budgetType === "DAILY" ? (
              <label className="field">الميزانية اليومية (د.أ)<input className="input" value={form.dailyBudget} onChange={(e) => setForm({ ...form, dailyBudget: e.target.value })} inputMode="decimal" dir="ltr" placeholder="0.00" /></label>
            ) : (
              <label className="field">ميزانية الحملة (د.أ)<input className="input" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} inputMode="decimal" dir="ltr" placeholder="0.00" /></label>
            )}
            <label className="field">من<input className="input" type="date" dir="ltr" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label>
            <label className="field">إلى {form.budgetType === "DAILY" && <span className="opt">(فارغ = مستمرة)</span>}<input className="input" type="date" dir="ltr" min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></label>
            <label className="field">عدد الرسائل <span className="opt">(اختياري)</span><input className="input" value={form.messagesCount} onChange={(e) => setForm({ ...form, messagesCount: e.target.value })} inputMode="numeric" dir="ltr" /></label>
            <label className="field">عدد التعليقات <span className="opt">(اختياري)</span><input className="input" value={form.commentsCount} onChange={(e) => setForm({ ...form, commentsCount: e.target.value })} inputMode="numeric" dir="ltr" /></label>
          </div>
          {preview && <p className="muted" style={{ margin: "4px 0 0" }}>المجموع: {preview}</p>}
          <div className="form-actions">
            <button className="btn btn-primary" disabled={busy} onClick={save}>حفظ</button>
            <button className="btn" onClick={() => { setEditing(null); setError(""); }}>إلغاء</button>
          </div>
        </section>
      )}

      <div className="card card-flush">
        {!list ? <div className="loading">جارٍ التحميل...</div> : list.length === 0 ? (
          <div className="empty">
            <h2>لا توجد حملات بعد</h2>
            <p className="muted">سجّل كل حملة ممولة وتكلفتها، ثم اختر الحملة عند إدخال الطلب لتعرف كم طلباً جلبت.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الحملة</th><th>المدة</th><th>الميزانية</th><th>صُرف حتى اليوم</th><th>الطلبات</th><th>تكلفة الطلب</th><th>ربح المسلَّم</th><th></th></tr></thead>
              <tbody>
                {list.map((c) => {
                  const running = !c.endDate || c.endDate >= today;
                  return (
                    <tr key={c.id} className="row">
                      <td className="full">
                        <b>{c.name}</b>
                        <div className="sub muted">
                          {platformLabels[c.platform]}
                          {(c.messagesCount > 0 || c.commentsCount > 0) && <> · {c.messagesCount} رسالة · {c.commentsCount} تعليق</>}
                        </div>
                      </td>
                      <td data-label="المدة">
                        {c.endDate ? dayRange(c.startDate, c.endDate) : <>منذ {shortDate(c.startDate)}</>}
                        {running && c.startDate <= today && <> <span className="pill pill-green">تعمل</span></>}
                      </td>
                      <td data-label="الميزانية">
                        {c.budgetType === "DAILY"
                          ? <><span className="num">{money(c.dailyBudget ?? 0)}</span> <small className="muted">د.أ يومياً</small>
                              <div className="sub muted">{c.totalCost === null ? "مستمرة" : `المجموع ${money(c.totalCost)} د.أ`}</div></>
                          : <><span className="num">{money(c.totalCost ?? 0)}</span> <small className="muted">د.أ للحملة</small>
                              {c.days && <div className="sub muted">{c.days} يوم</div>}</>}
                      </td>
                      <td data-label="صُرف حتى اليوم"><span className="num">{money(c.spentToDate)}</span> <small className="muted">د.أ</small></td>
                      <td data-label="الطلبات">{c.orders}{c.delivered > 0 && <span className="muted"> ({c.delivered} مُسلَّم)</span>}</td>
                      <td data-label="تكلفة الطلب">{c.costPerOrder === null ? <span className="muted">—</span> : <>{money(c.costPerOrder)} <small className="muted">د.أ</small></>}</td>
                      <td data-label="ربح المسلَّم" className={c.deliveredMargin - c.spentToDate < 0 ? "neg" : "pos"}>{money(c.deliveredMargin)}</td>
                      <td className="push">
                        <div className="row-actions">
                          <button className="btn btn-small" onClick={() => open(c)}>تعديل</button>
                          {c.orders === 0 && <button className="btn btn-small btn-danger" onClick={() => remove(c)}>حذف</button>}
                        </div>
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
