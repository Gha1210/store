"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Category, ProductSummary } from "@/lib/types";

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

  return (
    <>
      <div className="page-head">
        <h1>الموديلات</h1>
        <Link href="/admin/products/new" className="btn btn-primary">+ موديل جديد</Link>
      </div>
      <div className="card toolbar">
        <input className="input" placeholder="بحث بالاسم" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">كل الفئات</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          <option value="ACTIVE">ظاهر</option>
          <option value="HIDDEN">مخفي</option>
        </select>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card">
        {!items ? <div className="muted">جارٍ التحميل...</div> : items.length === 0 ? (
          <div className="muted">لا توجد موديلات. أضف أول موديل من الزر أعلاه.</div>
        ) : (
          <table className="table">
            <thead>
              <tr><th></th><th>الموديل</th><th>الفئة</th><th>سعر الجملة</th><th>سعر البيع</th><th>المخزون</th><th>الحالة</th></tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>{p.imageUrl ? <img className="thumb" src={p.imageUrl} alt="" /> : <div className="thumb-empty" />}</td>
                  <td><Link className="link" href={`/admin/products/${p.id}`}>{p.name}</Link></td>
                  <td>{p.categoryName}</td>
                  <td>{p.wholesalePrice.toFixed(2)}</td>
                  <td>{p.salePrice.toFixed(2)}</td>
                  <td>
                    <span className={p.totalStock === 0 ? "pill pill-red" : "pill pill-green"}>{p.totalStock}</span>
                    <span className="muted"> · {p.variantCount} متغير</span>
                  </td>
                  <td><span className={p.status === "ACTIVE" ? "pill pill-green" : "pill pill-gray"}>
                    {p.status === "ACTIVE" ? "ظاهر" : "مخفي"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
