"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import type { BlockedPhone, Customer, CustomerPage } from "@/lib/types";
import { dateTime, whatsapp } from "@/lib/format";
import Icon from "@/components/Icon";
import { Price } from "@/components/Garment";

const SIZE = 25;

const FILTERS = [
  { value: "", label: "الكل" },
  { value: "open", label: "عندها طلب مفتوح" },
  { value: "returns", label: "رجّعت أو رفضت" },
  { value: "account", label: "لها حساب على الموقع" },
  { value: "blocked", label: "محظورة" },
];

export default function CustomersPage() {
  const [data, setData] = useState<CustomerPage | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const [reset, setReset] = useState<Customer | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const p = new URLSearchParams({ page: String(page), size: String(SIZE) });
      if (q.trim()) p.set("q", q.trim());
      if (filter) p.set("filter", filter);
      setData(await api<CustomerPage>(`admin/customers?${p}`));
    } catch (e) { setError((e as Error).message); }
  }, [q, filter, page]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setError(""); setMsg("");
    try { await fn(); setMsg(ok); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const block = (c: Customer) => {
    const reason = prompt(`حظر ${c.phone} (${c.name}) من الطلب عبر الموقع؟\nاكتب السبب إن أردت، ثم اضغط موافق.`, "");
    if (reason === null) return;
    run(() => api<BlockedPhone[]>("admin/blocked-phones", { method: "POST", ...json({ phone: c.phone, reason }) }), "تم حظر الرقم");
  };

  const unblock = (c: Customer) => {
    if (!confirm(`إلغاء حظر ${c.phone}؟ ستتمكن من الطلب عبر الموقع مجدداً.`)) return;
    run(() => api(`admin/blocked-phones/${c.phone}`, { method: "DELETE" }), "تم إلغاء الحظر");
  };

  const savePassword = () => {
    if (!reset?.accountId) return;
    if (password.length < 8) { setMsg(""); setError("كلمة السر 8 أحرف على الأقل"); return; }
    const who = reset;
    run(async () => {
      await api(`admin/customers/${who.accountId}/password`, { method: "POST", ...json({ password }) });
      setReset(null); setPassword("");
    }, `تم تغيير كلمة سر ${who.name}. أرسلها لها على واتساب واطلب منها تغييرها.`);
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / SIZE)) : 1;
  const filtered = Boolean(q.trim() || filter);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الزبائن</h1>
          {data && <div className="muted">{data.total} زبونة{filtered ? " مطابقة" : ""}</div>}
        </div>
      </div>

      <p className="section-note" style={{ marginTop: 0 }}>
        كل رقم هاتف طلب من المتجر (من الموقع أو أدخله الموظفون)، وكل من فتحت حساباً على الموقع. «المدفوع» مجموع الطلبات التي وصلت.
      </p>

      <div className="filters">
        <label className="search">
          <Icon name="search" size={18} />
          <input className="input" placeholder="الاسم أو الهاتف" aria-label="بحث في الزبائن"
                 value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </label>
        <select className="input" value={filter} aria-label="فلتر"
                onChange={(e) => { setFilter(e.target.value); setPage(0); }}>
          {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      {reset && (
        <section className="card">
          <div className="card-head"><h2>كلمة سر جديدة لـ{reset.name}</h2></div>
          <p className="section-note">
            لمن نسيت كلمة السر وراسلتكم. اكتب كلمة سر مؤقتة وأرسلها لها على واتساب، وهي تغيّرها من حسابها.
          </p>
          <div className="form-grid one">
            <label className="field">كلمة السر الجديدة <span className="opt">(8 أحرف على الأقل)</span>
              <input className="input" value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" autoComplete="new-password" />
            </label>
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" disabled={busy || !password} onClick={savePassword}>حفظ كلمة السر</button>
            <button className="btn" onClick={() => { setReset(null); setPassword(""); }}>إلغاء</button>
          </div>
        </section>
      )}

      <div className="card card-flush">
        {!data ? <div className="loading">جارٍ التحميل...</div> : data.items.length === 0 ? (
          <div className="empty">
            <h2>{filtered ? "لا توجد زبائن مطابقة" : "لا توجد زبائن بعد"}</h2>
            <p className="muted">{filtered ? "غيّر البحث أو الفلتر." : "تظهر هنا كل زبونة بعد أول طلب لها."}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr><th>الزبونة</th><th>الطلبات</th><th>وصل</th><th>رجّعت/رفضت</th><th>المدفوع</th><th>آخر طلب</th><th>الحساب</th><th></th></tr>
              </thead>
              <tbody>
                {data.items.map((c) => (
                  <tr key={c.phone} className="row">
                    <td className="full">
                      <div className="name">{c.name}</div>
                      <div className="sub muted">
                        <a href={whatsapp(c.phone)} target="_blank" rel="noreferrer" dir="ltr" title="واتساب">{c.phone}</a>
                      </div>
                    </td>
                    <td data-label="الطلبات">
                      {c.orders === 0 ? <span className="muted">0</span>
                        : <Link href={`/admin/orders?q=${c.phone}`} title="عرض طلباتها">{c.orders}</Link>}
                      {c.open > 0 && <div className="sub muted">{c.open} مفتوح</div>}
                    </td>
                    <td data-label="وصل">{c.delivered}</td>
                    <td data-label="رجّعت/رفضت">
                      {c.returned > 0 ? <span className="pill pill-red">{c.returned}</span> : <span className="muted">0</span>}
                      {c.cancelled > 0 && <div className="sub muted">{c.cancelled} ملغى</div>}
                    </td>
                    <td data-label="المدفوع">{c.spent > 0 ? <Price value={c.spent} /> : <span className="muted">—</span>}</td>
                    <td data-label="آخر طلب">{c.lastOrderAt ? <span className="nowrap">{dateTime(c.lastOrderAt)}</span> : <span className="muted">—</span>}</td>
                    <td data-label="الحساب">
                      {c.blocked && <div><span className="pill pill-red">محظورة</span></div>}
                      {c.accountId ? <span className="pill pill-green">حساب على الموقع</span> : !c.blocked && <span className="muted">بدون حساب</span>}
                    </td>
                    <td className="push">
                      <div className="toolbar" style={{ justifyContent: "flex-end", flexWrap: "wrap" }}>
                        {c.accountId && (
                          <button className="btn btn-small" disabled={busy}
                                  onClick={() => { setReset(c); setPassword(""); setError(""); setMsg(""); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                            كلمة سر جديدة
                          </button>
                        )}
                        {c.blocked
                          ? <button className="btn btn-small" disabled={busy} onClick={() => unblock(c)}>إلغاء الحظر</button>
                          : <button className="btn btn-small btn-danger" disabled={busy} onClick={() => block(c)}>حظر</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {data && pages > 1 && (
        <div className="pager">
          <button className="btn btn-small" disabled={page === 0} onClick={() => setPage(page - 1)}>السابق</button>
          <span className="muted">صفحة {page + 1} من {pages}</span>
          <button className="btn btn-small" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>التالي</button>
        </div>
      )}
    </>
  );
}
