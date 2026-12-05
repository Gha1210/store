"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Area, InventoryRow } from "@/lib/types";
import StockAdjust from "@/components/StockAdjust";
import Movements from "@/components/Movements";
import Icon from "@/components/Icon";
import { ColorName, SizeTag, Stock } from "@/components/Garment";

/** Admin: stock with restock/correction and history. Staff: the same list, read only (owner's rule). */
export default function InventoryList({ area }: { area: Area }) {
  const admin = area === "admin";
  const [rows, setRows] = useState<InventoryRow[] | null>(null);
  const [lowOnly, setLowOnly] = useState(false);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [adjustId, setAdjustId] = useState<number | null>(null);
  const [historyId, setHistoryId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const p = new URLSearchParams({ lowOnly: String(lowOnly) });
      if (q) p.set("q", q);
      setRows(await api<InventoryRow[]>(`${area}/inventory?${p}`));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [area, lowOnly, q]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const total = rows?.reduce((s, r) => s + r.stockQty, 0) ?? 0;
  const out = rows?.filter((r) => r.stockQty === 0).length ?? 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الجرد</h1>
          {rows && <div className="muted">{total} قطعة في {rows.length} متغير{out ? `، منها ${out} نفدت` : ""}</div>}
        </div>
      </div>

      <div className="filters">
        <label className="search">
          <Icon name="search" size={18} />
          <input className="input" placeholder="ابحث باسم الموديل" aria-label="ابحث باسم الموديل"
                 value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
          المنخفض والنافد فقط
        </label>
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      <div className="card card-flush">
        {!rows ? <div className="loading">جارٍ التحميل...</div> : rows.length === 0 ? (
          <div className="empty">
            <h2>{lowOnly ? "لا يوجد مخزون منخفض" : "لا توجد نتائج"}</h2>
            <p className="muted">{lowOnly ? "كل المتغيرات فوق حد التنبيه." : "جرّب اسماً آخر."}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الموديل</th><th>اللون</th><th>المقاس</th><th>المتبقي</th>{admin && <th className="end">إجراءات</th>}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <Fragment key={r.variantId}>
                    <tr className="row">
                      <td className="full">
                        {admin ? (
                          <Link className="product-cell" href={`/admin/products/${r.productId}`}>
                            <span><div className="name">{r.productName}</div><div className="sub">{r.categoryName}</div></span>
                          </Link>
                        ) : (
                          <span className="product-cell">
                            <span><div className="name">{r.productName}</div><div className="sub">{r.categoryName}</div></span>
                          </span>
                        )}
                      </td>
                      <td><ColorName name={r.color} /></td>
                      <td><SizeTag size={r.size} /></td>
                      <td className="push"><Stock qty={r.stockQty} low={r.lowStockThreshold} /></td>
                      {admin && <td className="full">
                        <div className="row-actions">
                          <button className={adjustId === r.variantId ? "btn btn-small on" : "btn btn-small"}
                                  aria-expanded={adjustId === r.variantId}
                                  onClick={() => { setAdjustId(adjustId === r.variantId ? null : r.variantId); setHistoryId(null); }}>تعديل المخزون</button>
                          <button className={historyId === r.variantId ? "btn btn-small on" : "btn btn-small"}
                                  aria-expanded={historyId === r.variantId}
                                  onClick={() => { setHistoryId(historyId === r.variantId ? null : r.variantId); setAdjustId(null); }}>السجل</button>
                        </div>
                      </td>}
                    </tr>
                    {(adjustId === r.variantId || historyId === r.variantId) && (
                      <tr><td colSpan={5} className="expand-cell">
                        {adjustId === r.variantId && <StockAdjust variantId={r.variantId} onCancel={() => setAdjustId(null)} onDone={() => { setAdjustId(null); load(); }} />}
                        {historyId === r.variantId && <Movements variantId={r.variantId} />}
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
