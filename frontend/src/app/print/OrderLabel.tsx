import type { OrderDetail } from "@/lib/types";
import { dateOnly, dateTime, money } from "@/lib/format";

/** One 100x150 mm shipping label: who gets it, what to collect, what is inside. No wholesale prices. */
export default function OrderLabel({ o }: { o: OrderDetail }) {
  const paid = o.paymentStatus === "PAID";
  const pieces = o.items.reduce((s, i) => s + i.qty, 0);

  return (
    <article className="label" aria-label={`ملصق الطلب ${o.orderNo}`}>
      <header className="lb-head">
        <div>
          <div className="lb-no">{o.orderNo}</div>
          <div className="lb-small">{dateTime(o.createdAt)}</div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- black logo for the thermal printer */}
        <img className="lb-logo" src="/brand/ayla-lockup-black.png" alt="AYLA Store" />
      </header>

      <section>
        <div className="lb-label">إلى</div>
        <div className="lb-name">{o.customerName}</div>
        <div className="lb-phone">{o.phone}</div>
        <div><span className="lb-gov">{o.governorate}</span><span className="lb-address">{o.address}</span></div>
        {o.deliveryDate && <div className="lb-small" style={{ marginTop: "1mm" }}>موعد التوصيل: {dateOnly(o.deliveryDate)}</div>}
      </section>

      <section className="lb-cod">
        {paid ? (
          <>
            <div className="lb-cod-title">مدفوع مسبقاً</div>
            <div className="lb-cod-amount">0.00 <small>د.أ</small></div>
            <div className="lb-cod-title">لا يُحصَّل أي مبلغ</div>
          </>
        ) : (
          <>
            <div className="lb-cod-title">المبلغ المطلوب تحصيله</div>
            <div className="lb-cod-amount">{money(o.grandTotal)} <small>د.أ</small></div>
            <div className="lb-small">القطع {money(o.itemsTotal)} + التوصيل {money(o.deliveryFee)}</div>
            <div className="lb-refuse">
              عند رفض الطلب بعد المعاينة: تدفع أجور التوصيل فقط
              {o.deliveryFee > 0 && ` (${money(o.deliveryFee)} د.أ)`}
            </div>
          </>
        )}
      </section>

      <section>
        <div className="lb-label">المحتويات ({pieces} {pieces === 1 ? "قطعة" : "قطع"})</div>
        <table className="lb-items">
          <tbody>
            {o.items.map((i) => (
              <tr key={i.id}>
                <td className="q">{i.qty}×</td>
                <td>{i.productName}<div className="v">{i.color} — <span dir="ltr">{i.size}</span></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {o.notes && <section className="lb-notes">ملاحظات: {o.notes}</section>}

      <footer className="lb-foot">يُسمح للزبونة بمعاينة القطع قبل الاستلام</footer>
    </article>
  );
}
