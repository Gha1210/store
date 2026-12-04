"use client";

import { useCallback, useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import { type Audience, type Note, audienceLabels } from "@/lib/types";
import { dateOnly, dateTime } from "@/lib/format";
import { ammanToday } from "@/lib/dashboard";
import Icon from "@/components/Icon";

type Form = { body: string; audience: Audience; showUntil: string };
const blank: Form = { body: "", audience: "STAFF", showUntil: "" };

/** Short messages for the staff (their page, Step 7), for customers (the store, Step 8), or both. */
export default function NotesPage() {
  const [list, setList] = useState<Note[] | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try { setList(await api<Note[]>("admin/notes")); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  async function save() {
    setError(""); setMsg("");
    if (!form.body.trim()) { setError("اكتب نص الملاحظة"); return; }
    setBusy(true);
    try {
      const body = json({ ...form, showUntil: form.showUntil || null });
      if (editing === null) await api("admin/notes", { method: "POST", ...body });
      else await api(`admin/notes/${editing}`, { method: "PUT", ...body });
      setMsg(editing === null ? "تم نشر الملاحظة" : "تم حفظ الملاحظة");
      setForm(blank); setEditing(null);
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function remove(n: Note) {
    if (!confirm("حذف هذه الملاحظة؟")) return;
    setError(""); setMsg("");
    try { await api(`admin/notes/${n.id}/delete`, { method: "POST" }); setMsg("تم حذف الملاحظة"); await load(); }
    catch (e) { setError((e as Error).message); }
  }

  const edit = (n: Note) => {
    setEditing(n.id);
    setForm({ body: n.body, audience: n.audience, showUntil: n.showUntil && n.showUntil >= ammanToday() ? n.showUntil : "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الملاحظات العامة</h1>
          {list && <div className="muted">{list.filter((n) => n.active).length} ظاهرة الآن</div>}
        </div>
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <section className="card">
        <div className="card-head"><h2>{editing === null ? "ملاحظة جديدة" : "تعديل الملاحظة"}</h2></div>
        <label className="field">النص
          <textarea className="input" rows={3} maxLength={2000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })}
                    placeholder="مثلاً: الدوام يوم الجمعة من 4 العصر" />
        </label>
        <div className="form-grid" style={{ marginTop: 14 }}>
          <label className="field">تظهر لـ
            <select className="input" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as Audience })}>
              <option value="STAFF">الموظفين</option><option value="CUSTOMERS">الزبائن في المتجر</option><option value="ALL">الكل</option>
            </select>
          </label>
          <label className="field">تختفي بعد يوم <span className="opt">(فارغ = تبقى)</span>
            <input className="input" type="date" dir="ltr" min={ammanToday()} value={form.showUntil} onChange={(e) => setForm({ ...form, showUntil: e.target.value })} />
          </label>
        </div>
        <div className="form-actions">
          <button className="btn btn-primary" disabled={busy} onClick={save}>{editing === null ? "نشر" : "حفظ"}</button>
          {editing !== null && <button className="btn" onClick={() => { setEditing(null); setForm(blank); }}>إلغاء</button>}
        </div>
      </section>

      <div className="card card-flush">
        {!list ? <div className="loading">جارٍ التحميل...</div> : list.length === 0 ? (
          <div className="empty"><h2>لا توجد ملاحظات</h2><p className="muted">الملاحظات للموظفين تظهر في صفحتهم، وللزبائن في أعلى المتجر.</p></div>
        ) : (
          <div className="note-list">
            {list.map((n) => (
              <article key={n.id} className={n.active ? "note-item" : "note-item off"}>
                <p className="note-body">{n.body}</p>
                <div className="note-meta">
                  <span className={n.audience === "CUSTOMERS" ? "pill pill-accent" : n.audience === "STAFF" ? "pill pill-blue" : "pill pill-gray"}>
                    {audienceLabels[n.audience]}
                  </span>
                  <span className="muted">
                    {n.authorName} · {dateTime(n.createdAt)}
                    {n.showUntil && <> · {n.active ? "تظهر حتى" : "انتهت في"} {dateOnly(n.showUntil)}</>}
                  </span>
                  <span className="row-actions">
                    <button className="btn btn-small" onClick={() => edit(n)}>تعديل</button>
                    <button className="btn btn-small btn-danger" onClick={() => remove(n)}>حذف</button>
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
