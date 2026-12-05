"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { CashEntry } from "@/lib/types";
import { money, shortDate } from "@/lib/format";
import { num } from "@/lib/dashboard";
import RangeBar, { useRange } from "@/components/RangeBar";
import { ColorName, SizeTag } from "@/components/Garment";
import Icon from "@/components/Icon";

/** Stock bought for the shop. Rows are written by themselves when stock is added (new model or restock). */
export default function PurchasesPage() {
  const period = useRange("month");
  const [list, setList] = useState<CashEntry[] | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const key = period.key;
  useEffect(() => {
    if (!key) return;
    const [f, t] = key.split("_");
    let live = true;
    api<CashEntry[]>(`admin/finance/entries?kind=PURCHASE&from=${f}&to=${t}`)
      .then((l) => { if (live) setList(l); })
      .catch((e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [key, reload]);

  async function remove(e: CashEntry) {
    if (!confirm(`حذف شراء ${e.qty} قطعة من «${e.productName}» (${num(e.amount)} د.أ)؟\n`
      + "يرجع المبلغ إلى الصندوق، والمخزون يبقى كما هو. استخدمه فقط إذا لم تُدفع هذه البضاعة من الصندوق.")) return;
    setError(""); setMsg("");
    try { await api(`admin/finance/entries/${e.id}/delete`, { method: "POST" }); setMsg("تم حذف حركة الشراء"); setReload((n) => n + 1); }
    catch (err) { setError((err as Error).message); }
  }

  const total = list?.reduce((s, e) => s + e.amount, 0) ?? 0;
  const pieces = list?.reduce((s, e) => s + (e.qty ?? 0), 0) ?? 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>مشتريات البضاعة</h1>
          <div className="muted">كل إضافة مخزون تُخصم من الصندوق بسعر الجملة × الكمية</div>
        </div>
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <RangeBar r={period} presets={["month", "30", "custom"]} />

      <div className="card card-flush">
        {!list ? <div className="loading">جارٍ التحميل...</div> : list.length === 0 ? (
          <div className="empty">
            <h2>لا مشتريات في هذه المدة</h2>
            <p className="muted">عند إضافة موديل جديد بكمية، أو إضافة مخزون لقطعة، تظهر هنا وتُخصم من الصندوق.</p>
          </div>
        ) : (
          <>
            <div className="card-head" style={{ padding: "18px 20px 0" }}>
              <h2>{pieces} قطعة</h2><span className="muted">المجموع {num(total)} د.أ</span>
            </div>
            <div className="table-wrap">
              <table className="table stack">
                <thead><tr><th>التاريخ</th><th>الموديل</th><th>اللون</th><th>المقاس</th><th>الكمية × الجملة</th><th>المبلغ</th><th></th></tr></thead>
                <tbody>
                  {list.map((e) => (
                    <tr key={e.id} className="row">
                      <td data-label="التاريخ">{shortDate(e.date)}</td>
                      <td className="full">{e.productId ? <Link href={`/admin/products/${e.productId}`}><b>{e.productName}</b></Link> : <b>{e.productName}</b>}</td>
                      <td>{e.color && <ColorName name={e.color} />}</td>
                      <td>{e.size && <SizeTag size={e.size} />}</td>
                      <td data-label="الكمية × الجملة" dir="ltr" style={{ textAlign: "right" }}>{e.qty} × {money(e.unitCost ?? 0)}</td>
                      <td data-label="المبلغ"><span className="amt out" dir="ltr">{num(e.amount)}</span> <small className="muted">د.أ</small></td>
                      <td className="push"><button className="btn btn-small btn-danger" onClick={() => remove(e)}>حذف</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
