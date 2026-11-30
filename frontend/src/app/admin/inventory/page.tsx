"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { InventoryRow } from "@/lib/types";
import StockAdjust from "@/components/StockAdjust";
import Movements from "@/components/Movements";

export default function InventoryPage() {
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
      setRows(await api<InventoryRow[]>(`admin/inventory?${p}`));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [lowOnly, q]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <>
      <div className="page-head"><h1>الجرد</h1></div>
      <div className="card toolbar">
        <input className="input" placeholder="بحث باسم الموديل" value={q} onChange={(e) => setQ(e.target.value)} />
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}>
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
          المنخفض فقط
        </label>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card">
        {!rows ? <div className="muted">جارٍ التحميل...</div> : rows.length === 0 ? (
          <div className="muted">لا توجد نتائج.</div>
        ) : (
          <table className="table">
            <thead><tr><th>الموديل</th><th>الفئة</th><th>اللون</th><th>المقاس</th><th>المتبقي</th><th></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.variantId}>
                  <tr>
                    <td><Link className="link" href={`/admin/products/${r.productId}`}>{r.productName}</Link></td>
                    <td>{r.categoryName}</td><td>{r.color}</td><td>{r.size}</td>
                    <td><span className={r.stockQty === 0 ? "pill pill-red" : r.stockQty <= r.lowStockThreshold ? "pill pill-amber" : "pill pill-green"}>{r.stockQty}</span></td>
                    <td className="row-actions">
                      <button className="btn btn-small" onClick={() => { setAdjustId(adjustId === r.variantId ? null : r.variantId); setHistoryId(null); }}>تعديل المخزون</button>
                      <button className="btn btn-small" onClick={() => { setHistoryId(historyId === r.variantId ? null : r.variantId); setAdjustId(null); }}>السجل</button>
                    </td>
                  </tr>
                  {(adjustId === r.variantId || historyId === r.variantId) && (
                    <tr><td colSpan={6}>
                      {adjustId === r.variantId && <StockAdjust variantId={r.variantId} onCancel={() => setAdjustId(null)} onDone={() => { setAdjustId(null); load(); }} />}
                      {historyId === r.variantId && <Movements variantId={r.variantId} />}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
