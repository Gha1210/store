"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { DashboardData } from "@/lib/types";
import StatCard from "@/components/StatCard";
import { ColorName, SizeTag, Stock } from "@/components/Garment";
import { num } from "@/lib/dashboard";
import RangeBar, { useRange } from "@/components/RangeBar";
import Icon from "@/components/Icon";
import { statusLabels, statusTone } from "@/lib/types";

export default function DashboardView() {
  const period = useRange("7");
  const [data, setData] = useState<DashboardData | null>(null);
  const [doneKey, setDoneKey] = useState("");
  const [error, setError] = useState("");

  const key = period.key;
  const loading = Boolean(key) && key !== doneKey;

  useEffect(() => {
    if (!key) return;
    const [f, t] = key.split("_");
    let live = true;
    api<DashboardData>(`admin/dashboard?from=${f}&to=${t}`)
      .then((d) => { if (live) { setData(d); setError(""); } })
      .catch((e) => { if (live) setError((e as Error).message); })
      .finally(() => { if (live) setDoneKey(key); });
    return () => { live = false; };
  }, [key]);

  const p = data?.profit;
  const max = Math.max(1, ...(data?.topModels.map((m) => m.qty) ?? [1]));

  return (
    <>
      <RangeBar r={period} presets={["today", "7", "30", "month", "custom"]} busy={loading && Boolean(data)} />

      {error && <div className="error" role="alert">{error}</div>}

      {!data || !p ? (
        !error && <div className="card"><div className="loading">جارٍ التحميل...</div></div>
      ) : (
        <div className={loading ? "dash dash-busy" : "dash"}>
          <Link href="/admin/finance" className={data.cashBalance < 0 ? "cashbox cashbox-neg" : "cashbox"}>
            <Icon name="wallet" size={22} />
            <span className="cashbox-label">رصيد الصندوق الآن<small>كل ما دخل وخرج حتى اليوم، أياً كانت المدة</small></span>
            <b dir="ltr">{num(data.cashBalance)}<small>د.أ</small></b>
          </Link>

          <div className="ledger">
            <StatCard label="الطلبات الجديدة" value={num(data.orders.created)}
                      hint={data.orders.cancelled ? `${data.orders.cancelled} ملغى منها` : "طلبات أُنشئت في المدة"} />
            <StatCard label="المبيعات" value={num(p.sales)} unit="د.أ"
                      hint={`${p.piecesSold} قطعة في ${p.delivered} طلب مُسلَّم`} />
            <StatCard label="تكلفة الإعلانات" value={num(p.adCost)} unit="د.أ"
                      hint={p.activeCampaigns ? `${p.activeCampaigns} حملة في المدة` : "لا حملات في المدة"} />
            <StatCard label="صافي الربح" value={num(p.netProfit)} unit="د.أ"
                      hint="بعد الجملة والتوصيل والإعلانات والرواتب والمصاريف" highlight />
          </div>

          <div className="pipeline">
            <PipeCell label="بانتظار الدفع" n={data.pipeline.pendingPayment} />
            <PipeCell label="قيد التجهيز" n={data.pipeline.preparing} />
            <PipeCell label="تم الشحن" n={data.pipeline.shipped} />
            <PipeCell label="طلبات حذف" n={data.pipeline.pendingDeletes} warn />
          </div>

          <div className="grid2">
            <section className="card">
              <div className="card-head"><h2>كيف حُسب الربح</h2></div>
              <dl className="calc">
                <Line label="ربح القطع المسلَّمة" hint="سعر البيع ناقص سعر الجملة" v={p.itemsMargin} />
                <Line label="رسوم التوصيل المحصّلة" hint={settledHint(p)} v={p.deliveryFees} />
                <Line label="تكلفة المندوب" v={-p.deliveryCosts} />
                <Line label="الإعلانات" hint="حسب أيام كل حملة في المدة" v={-p.adCost} />
                <Line label="الرواتب" hint="المصروفة في المدة" v={-p.salaries} />
                <Line label="مصاريف أخرى" hint="إيجار، تغليف، ..." v={-p.expenses} />
                <Line label="صافي الربح" v={p.netProfit} total />
              </dl>
              {p.missingDeliveryCost > 0 && (
                <p className="notice calc-warn">
                  {p.missingDeliveryCost} طلب بلا تكلفة مندوب مسجّلة، فالربح أعلى من الحقيقي حتى تُدخلها من صفحة الطلب.
                </p>
              )}
            </section>

            <StatusChart statuses={data.statuses} total={data.orders.created} />
          </div>

          <section className="card">
            <div className="card-head"><h2>القطع المباعة لكل موديل</h2></div>
            {data.topModels.length === 0 ? (
              <p className="muted">لا طلبات مُسلَّمة في هذه المدة.</p>
            ) : data.topModels.map((m) => (
              <div className="bar-row" key={m.productId}>
                <Link href={`/admin/products/${m.productId}`} className="bar-name">{m.name}</Link>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(m.qty / max) * 100}%` }} /></div>
                <b>{m.qty}</b>
              </div>
            ))}
          </section>

          <section className="card">
            <div className="card-head">
              <h2>قارب على النفاد{data.lowStockTotal > 0 && <span className="muted count"> ({data.lowStockTotal})</span>}</h2>
              <Link href="/admin/inventory" className="link">افتح الجرد</Link>
            </div>
            {data.lowStock.length === 0 ? (
              <p className="muted">كل القطع فوق حد التنبيه.</p>
            ) : (
              <div className="table-wrap">
                <table className="table stack">
                  <thead><tr><th>الموديل</th><th>اللون</th><th>المقاس</th><th>المتبقي</th></tr></thead>
                  <tbody>
                    {data.lowStock.map((r) => (
                      <tr key={r.variantId} className="row">
                        <td className="full"><Link href={`/admin/products/${r.productId}`}><b>{r.productName}</b></Link></td>
                        <td><ColorName name={r.color} /></td>
                        <td><SizeTag size={r.size} /></td>
                        <td className="push"><Stock qty={r.stockQty} low={r.threshold} /></td>
                      </tr>
                    ))}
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

/** Orders created in the range by where they are now. One hue: the label names the status, the bar shows how many. */
function StatusChart({ statuses, total }: { statuses: DashboardData["statuses"]; total: number }) {
  const max = Math.max(1, ...statuses.map((x) => x.count));
  return (
    <section className="card">
      <div className="card-head"><h2>حالة الطلبات</h2><span className="muted">{total} طلب أُنشئ في المدة</span></div>
      {total === 0 ? <p className="muted">لا طلبات في هذه المدة.</p> : (
        <ul className="status-chart" aria-label="عدد الطلبات حسب الحالة">
            {statuses.map((x) => {
              const pct = Math.round((x.count / total) * 100);
              const tip = `${statusLabels[x.status]}: ${x.count} طلب (${pct}٪)`;
              return (
                <li key={x.status} className={x.count === 0 ? "zero" : undefined} title={tip}>
                  <span className="status-name"><span className={`pill ${statusTone[x.status]}`}>{statusLabels[x.status]}</span></span>
                  <span className="bar-track" aria-hidden="true">
                    <span className="bar-fill" style={{ width: `${(x.count / max) * 100}%` }} />
                  </span>
                  <b>{x.count}</b>
                  <span className="muted pct">{pct}٪</span>
                </li>
              );
            })}
        </ul>
      )}
    </section>
  );
}

function settledHint(p: DashboardData["profit"]) {
  const parts = [`${p.delivered} مُسلَّم`];
  if (p.returned) parts.push(`${p.returned} مرتجع`);
  if (p.refused) parts.push(`${p.refused} مرفوض`);
  return parts.join("، ");
}

function Line({ label, hint, v, total }: { label: string; hint?: string; v: number; total?: boolean }) {
  return (
    <div className={total ? "calc-row calc-total" : "calc-row"}>
      <dt>{label}{hint && <small>{hint}</small>}</dt>
      <dd dir="ltr" className={v < 0 ? "neg" : undefined}>{v < 0 ? "−" : total ? "" : "+"}{num(Math.abs(v))}<small>د.أ</small></dd>
    </div>
  );
}

function PipeCell({ label, n, warn }: { label: string; n: number; warn?: boolean }) {
  return (
    <Link href="/admin/orders" className={warn && n > 0 ? "pipe pipe-warn" : "pipe"}>
      <span>{label}</span><b>{n}</b>
    </Link>
  );
}
