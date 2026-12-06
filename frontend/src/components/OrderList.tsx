"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import {
  type Area, type OrderMeta, type OrderPage, type OrderStatus, type PaymentStatus,
  paymentLabels, paymentTone, sourceLabels, statusLabels, statusTone,
} from "@/lib/types";
import { dateTime } from "@/lib/format";
import Icon from "@/components/Icon";
import { Price } from "@/components/Garment";

const SIZE = 25;

export default function OrderList({ area }: { area: Area }) {
  const [data, setData] = useState<OrderPage | null>(null);
  const [meta, setMeta] = useState<OrderMeta | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [payment, setPayment] = useState("");
  const [createdBy, setCreatedBy] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [deletePending, setDeletePending] = useState(false);
  const [newWebsite, setNewWebsite] = useState(false);
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const p = new URLSearchParams({ page: String(page), size: String(SIZE) });
      if (q.trim()) p.set("q", q.trim());
      if (status) p.set("status", status);
      if (payment) p.set("paymentStatus", payment);
      if (createdBy) p.set("createdBy", createdBy);
      if (from) p.set("from", from);
      if (to) p.set("to", to);
      if (deletePending) p.set("deletePending", "true");
      if (newWebsite) p.set("newWebsite", "true");
      setData(await api<OrderPage>(`${area}/orders?${p}`));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [area, q, status, payment, createdBy, from, to, deletePending, newWebsite, page]);

  // ?q=<phone> comes from the customers page; ?new=1 from the "new website orders" badge in the sidebar.
  const search = useSearchParams();
  const urlQ = search.get("q");
  const urlNew = search.get("new") === "1";
  useEffect(() => {
    const t = setTimeout(() => {
      if (urlQ) setQ(urlQ);
      if (urlNew) { setNewWebsite(true); setPage(0); }
    }, 0);
    return () => clearTimeout(t);
  }, [urlQ, urlNew]);
  useEffect(() => {
    api<OrderMeta>(`${area}/orders/meta`).then(setMeta).catch(() => {});
  }, [area]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  // Any filter change starts again from the first page.
  const filter = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0); };

  const filtered = Boolean(q || status || payment || createdBy || from || to || deletePending || newWebsite);
  const pages = data ? Math.max(1, Math.ceil(data.total / SIZE)) : 1;
  const exportQuery = new URLSearchParams(Object.entries({ from, to, status }).filter(([, val]) => val)).toString();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الطلبات</h1>
          {data && <div className="muted">{data.total} طلب{filtered ? " مطابق للبحث" : ""}</div>}
        </div>
        <div className="toolbar">
          <a href="/print/orders/batch" target="_blank" rel="noreferrer" className="btn"
             title="ملصق لكل طلب «قيد التجهيز»، كل ملصق في صفحة">
            <Icon name="printer" size={18} />طباعة الطلبات الجديدة
          </a>
          {area === "admin" && (
            <details className="wa-menu export-menu">
              <summary className="btn" title="ملف يفتح في Excel، حسب المدة والحالة المختارة (هذا الشهر إذا لم تختر مدة)">تصدير Excel</summary>
              <div className="wa-list" role="menu">
                <a role="menuitem" href={`/api/proxy/admin/export/orders?${exportQuery}`} download>الطلبات (طلب في كل سطر)</a>
                <a role="menuitem" href={`/api/proxy/admin/export/order-items?${exportQuery}`} download>القطع (قطعة في كل سطر)</a>
              </div>
            </details>
          )}
          <Link href={`/${area}/orders/new`} className="btn btn-primary"><Icon name="plus" size={18} />طلب جديد</Link>
        </div>
      </div>

      <div className="filters">
        <label className="search">
          <Icon name="search" size={18} />
          <input className="input" placeholder="رقم الطلب، الاسم أو الهاتف" aria-label="بحث في الطلبات"
                 value={q} onChange={(e) => filter(setQ)(e.target.value)} />
        </label>
        <select className="input" value={status} onChange={(e) => filter(setStatus)(e.target.value)} aria-label="الحالة">
          <option value="">كل الحالات</option>
          {(Object.keys(statusLabels) as OrderStatus[]).map((s) => <option key={s} value={s}>{statusLabels[s]}</option>)}
        </select>
        <select className="input" value={payment} onChange={(e) => filter(setPayment)(e.target.value)} aria-label="الدفع">
          <option value="">كل حالات الدفع</option>
          {(Object.keys(paymentLabels) as PaymentStatus[]).map((s) => <option key={s} value={s}>{paymentLabels[s]}</option>)}
        </select>
        {meta && meta.staff.length > 1 && (
          <select className="input" value={createdBy} onChange={(e) => filter(setCreatedBy)(e.target.value)} aria-label="أنشأه">
            <option value="">كل الموظفين</option>
            {meta.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </div>
      <div className="filters">
        <label className="date-filter">من<input className="input" type="date" value={from} onChange={(e) => filter(setFrom)(e.target.value)} dir="ltr" /></label>
        <label className="date-filter">إلى<input className="input" type="date" value={to} onChange={(e) => filter(setTo)(e.target.value)} dir="ltr" /></label>
        <label className="check">
          <input type="checkbox" checked={deletePending} onChange={(e) => filter(setDeletePending)(e.target.checked)} />
          طلبات حذف بانتظار الموافقة
        </label>
        <label className="check" title="من الموقع، ولم يغيّر أحد من الفريق حالتها أو دفعها أو قطعها بعد">
          <input type="checkbox" checked={newWebsite} onChange={(e) => filter(setNewWebsite)(e.target.checked)} />
          جديدة من الموقع لم يتعامل معها أحد
        </label>
        {filtered && (
          <button className="btn btn-small" onClick={() => {
            setQ(""); setStatus(""); setPayment(""); setCreatedBy(""); setFrom(""); setTo(""); setDeletePending(false); setNewWebsite(false); setPage(0);
          }}>مسح الفلاتر</button>
        )}
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      <div className="card card-flush">
        {!data ? <div className="loading">جارٍ التحميل...</div> : data.items.length === 0 ? (
          filtered ? (
            <div className="empty"><h2>لا توجد طلبات مطابقة</h2><p className="muted">غيّر البحث أو الفلاتر.</p></div>
          ) : (
            <div className="empty">
              <h2>لا توجد طلبات بعد</h2>
              <p className="muted">سجّل طلبات فيسبوك وإنستغرام من هنا، والمخزون ينقص تلقائياً.</p>
              <Link href={`/${area}/orders/new`} className="btn btn-primary"><Icon name="plus" size={18} />طلب جديد</Link>
            </div>
          )
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr><th>الطلب</th><th>الزبونة</th><th>القطع</th><th>المجموع</th><th>الحالة</th><th>الدفع</th><th>أنشأه</th></tr>
              </thead>
              <tbody>
                {data.items.map((o) => (
                  <tr key={o.id} className="row">
                    <td className="full">
                      <Link href={`/${area}/orders/${o.id}`} className="order-no">{o.orderNo}</Link>
                      <div className="sub muted">{dateTime(o.createdAt)}</div>
                    </td>
                    <td className="full">
                      <div className="name">{o.customerName}</div>
                      <div className="sub muted"><span dir="ltr">{o.phone}</span> · {o.governorate}</div>
                    </td>
                    <td className="num" data-label="القطع">{o.itemCount}</td>
                    <td data-label="المجموع"><Price value={o.grandTotal} /></td>
                    <td data-label="الحالة">
                      <span className={`pill ${statusTone[o.status]}`}>{statusLabels[o.status]}</span>
                      {o.deletePending && <div><span className="pill pill-red" style={{ marginTop: 4 }}>طلب حذف</span></div>}
                    </td>
                    <td data-label="الدفع">
                      <span className={`pill ${paymentTone[o.paymentStatus]}`}>{paymentLabels[o.paymentStatus]}</span>
                      <div className="sub muted">{o.paymentMethod === "CLIQ" ? "كليك" : "عند الاستلام"}</div>
                    </td>
                    <td data-label="أنشأه">
                      {o.createdByName ?? "—"}
                      <div className="sub muted">{sourceLabels[o.source]}</div>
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
