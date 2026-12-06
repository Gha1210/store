"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { type ProductReport, type ReportProduct, returnRate } from "@/lib/types";
import { dateOnly } from "@/lib/format";
import RangeBar, { useRange } from "@/components/RangeBar";
import { Price } from "@/components/Garment";
import StatCard from "@/components/StatCard";

type Sort = "ordered" | "profit" | "returns" | "idle";
const sorts: { value: Sort; label: string }[] = [
  { value: "ordered", label: "الأكثر طلباً" },
  { value: "profit", label: "الأكثر ربحاً" },
  { value: "returns", label: "الأعلى إرجاعاً" },
  { value: "idle", label: "الراكدة (عليها مخزون ولم تُطلب)" },
];

const pct = (r: number | null) => (r === null ? "—" : `${Math.round(r * 100)}%`);

function sortRows(rows: ReportProduct[], sort: Sort): ReportProduct[] {
  const list = [...rows];
  switch (sort) {
    case "ordered": return list.sort((a, b) => b.ordered - a.ordered || b.delivered - a.delivered);
    case "profit": return list.sort((a, b) => b.profit - a.profit);
    case "returns": return list.filter((p) => p.returned > 0)
      .sort((a, b) => (returnRate(b) ?? 0) - (returnRate(a) ?? 0) || b.returned - a.returned);
    case "idle": return list.filter((p) => p.ordered === 0 && p.stock > 0 && !p.deleted)
      .sort((a, b) => (a.lastOrderedAt ?? "").localeCompare(b.lastOrderedAt ?? "") || b.stock - a.stock);
  }
}

export default function ProductReportPage() {
  const period = useRange("30");
  const [data, setData] = useState<ProductReport | null>(null);
  const [doneKey, setDoneKey] = useState("");
  const [sort, setSort] = useState<Sort>("ordered");
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState("");

  const key = period.key;
  useEffect(() => {
    if (!key) return;
    const [f, t] = key.split("_");
    let live = true;
    api<ProductReport>(`admin/reports/products?from=${f}&to=${t}`)
      .then((r) => { if (live) { setData(r); setError(""); } })
      .catch((e) => { if (live) setError((e as Error).message); })
      .finally(() => { if (live) setDoneKey(key); });
    return () => { live = false; };
  }, [key]);
  const loading = Boolean(key) && doneKey !== key;

  const rows = useMemo(() => (data ? sortRows(data.products, sort) : []), [data, sort]);
  const totals = useMemo(() => (data?.products ?? []).reduce(
    (t, p) => ({ ordered: t.ordered + p.ordered, delivered: t.delivered + p.delivered, returned: t.returned + p.returned, profit: t.profit + p.profit }),
    { ordered: 0, delivered: 0, returned: 0, profit: 0 }), [data]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>أداء الموديلات</h1>
          <div className="muted">حسب الطلبات التي أُنشئت في المدة. الطلبات الملغاة لا تُحسب.</div>
        </div>
      </div>

      <RangeBar r={period} presets={["7", "30", "month", "custom"]} busy={loading && Boolean(data)} />
      {error && <div className="error" role="alert">{error}</div>}

      {data && (
        <div className="ledger" style={{ marginBottom: 16 }}>
          <StatCard label="قطع مطلوبة" value={String(totals.ordered)} />
          <StatCard label="وصلت" value={String(totals.delivered)} />
          <StatCard label="رجعت أو رُفضت" value={String(totals.returned)} hint={`نسبة الإرجاع ${pct(returnRate(totals))}`} />
          <StatCard label="ربح القطع الواصلة" value={totals.profit.toFixed(2)} unit="د.أ" highlight />
        </div>
      )}

      <div className="filters">
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="الترتيب">
          {sorts.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      <div className={loading ? "card card-flush dash-busy" : "card card-flush"}>
        {!data ? <div className="loading">جارٍ التحميل...</div> : rows.length === 0 ? (
          <div className="empty">
            <h2>{sort === "returns" ? "لا توجد إرجاعات في هذه المدة" : sort === "idle" ? "لا توجد موديلات راكدة" : "لا توجد موديلات"}</h2>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr><th>الموديل</th><th>مطلوب</th><th>وصل</th><th>رجع/رُفض</th><th>نسبة الإرجاع</th><th>الربح</th><th>المخزون</th><th>آخر طلب</th></tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <Fragment key={p.id}>
                    <tr className="row">
                      <td className="full">
                        {p.deleted ? <span className="name">{p.name}</span>
                          : <Link href={`/admin/products/${p.id}`} className="name">{p.name}</Link>}
                        <div className="sub muted">
                          {p.category}{p.deleted && " · محذوف"}
                          {p.variants.length > 1 && (
                            <> · <button type="button" className="link-btn" onClick={() => setOpen(open === p.id ? null : p.id)}
                                         aria-expanded={open === p.id}>
                              {open === p.id ? "إخفاء الألوان والمقاسات" : `${p.variants.length} لون/مقاس`}
                            </button></>
                          )}
                        </div>
                      </td>
                      <td data-label="مطلوب" className="num">{p.ordered}</td>
                      <td data-label="وصل" className="num">{p.delivered}</td>
                      <td data-label="رجع/رُفض">{p.returned > 0 ? <span className="pill pill-red">{p.returned}</span> : <span className="muted">0</span>}</td>
                      <td data-label="نسبة الإرجاع" className="num">{pct(returnRate(p))}</td>
                      <td data-label="الربح">{p.profit !== 0 ? <Price value={p.profit} /> : <span className="muted">—</span>}</td>
                      <td data-label="المخزون" className="num">{p.stock}</td>
                      <td data-label="آخر طلب">{p.lastOrderedAt ? <span className="nowrap">{dateOnly(p.lastOrderedAt)}</span> : <span className="muted">لم يُطلب بعد</span>}</td>
                    </tr>
                    {open === p.id && p.variants.map((v) => (
                      <tr key={`v-${v.id}`} className="row variant-row">
                        <td className="full"><span className="muted">↳</span> {v.color} / {v.size}</td>
                        <td data-label="مطلوب" className="num">{v.ordered}</td>
                        <td data-label="وصل" className="num">{v.delivered}</td>
                        <td data-label="رجع/رُفض">{v.returned > 0 ? <span className="pill pill-red">{v.returned}</span> : <span className="muted">0</span>}</td>
                        <td data-label="نسبة الإرجاع" className="num">{pct(returnRate(v))}</td>
                        <td></td>
                        <td data-label="المخزون" className="num">{v.stock}</td>
                        <td></td>
                      </tr>
                    ))}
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
