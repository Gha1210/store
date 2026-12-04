"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { DashboardData } from "@/lib/types";
import StatCard from "@/components/StatCard";
import { ColorName, SizeTag, Stock } from "@/components/Garment";

type Preset = "today" | "7" | "30" | "custom";
const presets: { id: Preset; label: string }[] = [
  { id: "today", label: "اليوم" },
  { id: "7", label: "آخر 7 أيام" },
  { id: "30", label: "آخر 30 يوماً" },
  { id: "custom", label: "مدة مخصصة" },
];

/** Today's date in Amman as YYYY-MM-DD. */
const ammanToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" }).format(new Date());
const minusDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
/** 1,234 or 1,234.50; negatives get a real minus sign kept on the left inside Arabic (RTL) text. */
const num = (n: number) => {
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  return n < 0 ? `\u200E\u2212${s}` : s;
};

function rangeFor(preset: Preset, from: string, to: string): [string, string] | null {
  const today = ammanToday();
  if (preset === "today") return [today, today];
  if (preset === "7") return [minusDays(today, 6), today];
  if (preset === "30") return [minusDays(today, 29), today];
  return from && to && from <= to ? [from, to] : null;
}

export default function DashboardView() {
  const [preset, setPreset] = useState<Preset>("7");
  const [from, setFrom] = useState(() => minusDays(ammanToday(), 6));
  const [to, setTo] = useState(ammanToday);
  const [data, setData] = useState<DashboardData | null>(null);
  const [doneKey, setDoneKey] = useState("");
  const [error, setError] = useState("");

  const range = rangeFor(preset, from, to);
  const key = range ? range.join("_") : "";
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

  const pick = (p: Preset) => {
    if (p === "custom" && range) { setFrom(range[0]); setTo(range[1]); }
    setPreset(p);
  };

  const p = data?.profit;
  const max = Math.max(1, ...(data?.topModels.map((m) => m.qty) ?? [1]));

  return (
    <>
      <div className="range-bar">
        <div className="segmented" role="group" aria-label="المدة">
          {presets.map((x) => (
            <button key={x.id} type="button" aria-pressed={preset === x.id}
                    className={preset === x.id ? "seg seg-on" : "seg"} onClick={() => pick(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="filters">
            <label className="date-filter">من<input className="input" type="date" dir="ltr" value={from} max={to}
                   onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="date-filter">إلى<input className="input" type="date" dir="ltr" value={to} min={from}
                   onChange={(e) => setTo(e.target.value)} /></label>
          </div>
        )}
        {loading && data && <span className="muted range-note">جارٍ التحديث...</span>}
      </div>

      {error && <div className="error" role="alert">{error}</div>}
      {!range && <div className="notice">اختر تاريخ بداية قبل تاريخ النهاية.</div>}

      {!data || !p ? (
        !error && <div className="card"><div className="loading">جارٍ التحميل...</div></div>
      ) : (
        <div className={loading ? "dash dash-busy" : "dash"}>
          <div className="ledger">
            <StatCard label="الطلبات الجديدة" value={num(data.orders.created)}
                      hint={data.orders.cancelled ? `${data.orders.cancelled} ملغى منها` : "طلبات أُنشئت في المدة"} />
            <StatCard label="المبيعات" value={num(p.sales)} unit="د.أ"
                      hint={`${p.piecesSold} قطعة في ${p.delivered} طلب مُسلَّم`} />
            <StatCard label="تكلفة الإعلانات" value={num(p.adCost)} unit="د.أ"
                      hint={p.activeCampaigns ? `${p.activeCampaigns} حملة في المدة` : "لا حملات في المدة"} />
            <StatCard label="صافي الربح" value={num(p.netProfit)} unit="د.أ"
                      hint="بعد الجملة والإعلانات والتوصيل" highlight />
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
                <Line label="الإعلانات" hint="موزّعة على أيام كل حملة" v={-p.adCost} />
                <Line label="صافي الربح" v={p.netProfit} total />
              </dl>
              {p.missingDeliveryCost > 0 && (
                <p className="notice calc-warn">
                  {p.missingDeliveryCost} طلب بلا تكلفة مندوب مسجّلة، فالربح أعلى من الحقيقي حتى تُدخلها من صفحة الطلب.
                </p>
              )}
            </section>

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
          </div>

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
