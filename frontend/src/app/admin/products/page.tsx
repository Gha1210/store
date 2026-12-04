"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Category, ProductSummary } from "@/lib/types";
import Icon from "@/components/Icon";
import { Price, Stock } from "@/components/Garment";

export default function ProductsPage() {
  const [items, setItems] = useState<ProductSummary[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const p = new URLSearchParams();
      if (q) p.set("q", q);
      if (cat) p.set("categoryId", cat);
      if (status) p.set("status", status);
      setItems(await api<ProductSummary[]>(`admin/products?${p}`));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [q, cat, status]);

  useEffect(() => {
    api<Category[]>("admin/categories").then(setCats).catch(() => {});
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const filtered = Boolean(q || cat || status);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الموديلات</h1>
          {items && <div className="muted">{items.length} موديل{filtered ? " مطابق للبحث" : ""}</div>}
        </div>
        <Link href="/admin/products/new" className="btn btn-primary"><Icon name="plus" size={18} />موديل جديد</Link>
      </div>

      <div className="filters">
        <label className="search">
          <Icon name="search" size={18} />
          <input className="input" placeholder="ابحث باسم الموديل" aria-label="ابحث باسم الموديل"
                 value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="الفئة">
          <option value="">كل الفئات</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="الحالة">
          <option value="">كل الحالات</option>
          <option value="ACTIVE">ظاهر في المتجر</option>
          <option value="HIDDEN">مخفي</option>
        </select>
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      <div className="card card-flush">
        {!items ? <div className="loading">جارٍ التحميل...</div> : items.length === 0 ? (
          filtered ? (
            <div className="empty">
              <h2>لا توجد موديلات مطابقة</h2>
              <p className="muted">غيّر البحث أو الفئة أو الحالة.</p>
            </div>
          ) : (
            <div className="empty">
              <h2>لا توجد موديلات بعد</h2>
              <p className="muted">أضف أول موديل مع ألوانه ومقاساته وصوره.</p>
              <Link href="/admin/products/new" className="btn btn-primary"><Icon name="plus" size={18} />موديل جديد</Link>
            </div>
          )
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr><th>الموديل</th><th>سعر الجملة</th><th>سعر البيع</th><th>المخزون</th><th>الحالة</th></tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id} className="row">
                    <td className="full">
                      <Link className="product-cell" href={`/admin/products/${p.id}`}>
                        {p.imageUrl ? <img className="thumb" src={p.imageUrl} alt="" /> : <div className="thumb-empty" />}
                        <span>
                          <div className="name">{p.name}</div>
                          <div className="sub">{p.categoryName}</div>
                        </span>
                      </Link>
                    </td>
                    <td data-label="الجملة"><Price value={p.wholesalePrice} /></td>
                    <td data-label="البيع"><Price value={p.salePrice} /></td>
                    <td data-label="المخزون">
                      <Stock qty={p.totalStock} />
                      <div className="sub muted">في {p.variantCount} {p.variantCount === 1 ? "متغير" : "متغيرات"}</div>
                    </td>
                    <td className="push"><span className={p.status === "ACTIVE" ? "pill pill-green" : "pill pill-gray"}>
                      {p.status === "ACTIVE" ? "ظاهر" : "مخفي"}</span></td>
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
