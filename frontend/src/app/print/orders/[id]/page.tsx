import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { BACKEND_URL, TOKEN_COOKIE } from "@/lib/backend";
import type { OrderDetail } from "@/lib/types";
import { dateOnly, dateTime, money } from "@/lib/format";
import AutoPrint from "./AutoPrint";
import "../../label.css";

export const metadata = { title: "ملصق الطلب" };

/** Shipping label for the parcel: who gets it, what to collect, what is inside. No wholesale prices. */
export default async function PrintOrderLabel({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") redirect("/login");
  const { id } = await params;
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  const res = await fetch(`${BACKEND_URL}/api/admin/orders/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 404 || res.status === 400) notFound();
  if (!res.ok) throw new Error("تعذّر تحميل الطلب");
  const o = (await res.json()) as OrderDetail;

  const paid = o.paymentStatus === "PAID";
  const pieces = o.items.reduce((s, i) => s + i.qty, 0);

  return (
    <div className="label-screen">
      <div className="label-toolbar">
        <AutoPrint />
        <a className="btn" href={`/admin/orders/${o.id}`}>رجوع للطلب</a>
        <p className="muted">
          في نافذة الطباعة: اختر طابعة الملصقات، حجم الورق 100×150 ملم (4×6 إنش)، الهوامش: بلا، المقياس: 100%.
        </p>
      </div>

      <article className="label" aria-label={`ملصق الطلب ${o.orderNo}`}>
        <header className="lb-head">
          <div>
            <div className="lb-no">{o.orderNo}</div>
            <div className="lb-small">{dateTime(o.createdAt)}</div>
          </div>
          <div className="lb-brand">متجري</div>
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
                {o.deliveryFee > 0
                  ? `عند رفض الطلب بعد المعاينة: تُحصَّل أجرة التوصيل فقط ${money(o.deliveryFee)} د.أ`
                  : "عند رفض الطلب بعد المعاينة: لا يُحصَّل أي مبلغ"}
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
    </div>
  );
}
