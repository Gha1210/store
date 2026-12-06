"use client";

import Link from "next/link";
import { itemCount, itemsTotal } from "@/lib/cart";
import { jod, pieces } from "@/lib/shop-types";
import CartLines from "./CartLines";
import { useCheckedCart } from "./useCheckedCart";

export default function CartView({ deliveryFee }: { deliveryFee: number }) {
  const { lines, checking, notes, issues, blocked } = useCheckedCart();
  const total = itemsTotal(lines);

  if (!checking && lines.length === 0) {
    return (
      <div className="sh-empty">
        <h1>سلتك فارغة</h1>
        {notes.map((n) => <p key={n}>{n}</p>)}
        <p>اكتشفي القطع الجديدة وأضيفي ما يعجبك.</p>
        <Link href="/" className="sh-btn">تسوّقي الآن</Link>
      </div>
    );
  }

  return (
    <>
      <div className="sh-pagehead"><h1>السلة</h1>{lines.length > 0 && <p>{pieces(itemCount(lines))}</p>}</div>
      <div className="sh-two">
        <div className="sh-stack">
          {notes.length > 0 && <div className="sh-note" role="status">{notes.map((n) => <div key={n}>{n}</div>)}</div>}
          <div className="sh-box">
            {checking && lines.length === 0 ? <p className="sh-muted">جارٍ التحميل...</p> : <CartLines lines={lines} issues={issues} editable />}
          </div>
        </div>
        <aside className="sh-box sh-sticky" aria-label="ملخص الطلب">
          <h2>الملخص</h2>
          <div className="sum">
            <div><span>مجموع القطع</span><span className="num">{jod(total)}</span></div>
            <div><span>التوصيل</span><span className="num">{deliveryFee > 0 ? jod(deliveryFee) : "مجاني"}</span></div>
            <div className="total"><span>الإجمالي</span><span className="num">{jod(total + deliveryFee)}</span></div>
          </div>
          <Link href={blocked || checking ? "#" : "/checkout"} aria-disabled={blocked || checking}
                className="sh-btn sh-btn-block" style={{ marginTop: 16, ...(blocked || checking ? { opacity: .55, pointerEvents: "none" } : {}) }}>
            متابعة الطلب
          </Link>
          {blocked && <p className="cl-warn" style={{ marginTop: 10 }}>عدّلي القطع المعلَّمة أولاً.</p>}
          <p className="sh-muted" style={{ marginBottom: 0 }}>الدفع عند الاستلام أو بتحويل كليك. عاينيها قبل الدفع.</p>
        </aside>
      </div>
    </>
  );
}
