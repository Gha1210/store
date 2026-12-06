"use client";

import Link from "next/link";
import { useState } from "react";
import Icon from "@/components/Icon";
import { WhatsAppIcon } from "@/app/print/BrandIcons";
import { dateTime, whatsapp } from "@/lib/format";
import { jod, pieces, shopStatus, type ShopOrder } from "@/lib/shop-types";
import type { OrderStatus } from "@/lib/types";

const FLOW: OrderStatus[] = ["PENDING_PAYMENT", "PREPARING", "SHIPPED", "DELIVERED"];
const STOPPED: OrderStatus[] = ["CANCELLED", "RETURNED", "REFUSED"];

/** One order as the customer sees it: progress, CliQ instructions, pieces, totals and a WhatsApp button. */
export default function OrderStatusView({ o, justPlaced = false }: { o: ShopOrder; justPlaced?: boolean }) {
  const [copied, setCopied] = useState(false);
  const flow = o.paymentMethod === "CLIQ" ? FLOW : FLOW.slice(1);
  const reached = flow.indexOf(o.status);
  const stopped = STOPPED.includes(o.status);
  const count = o.items.reduce((s, i) => s + i.qty, 0);
  const waText = `مرحباً، بخصوص طلبي رقم ${o.orderNo}`;

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* no clipboard */ }
  }

  return (
    <div className="sh-narrow sh-stack">
      <div className="os-head">
        {justPlaced && <span className="os-check"><Icon name="check" size={30} /></span>}
        <h1>{justPlaced ? "وصلنا طلبك، شكراً لك!" : "حالة الطلب"}</h1>
        <span className="sh-muted">رقم الطلب</span>
        <span className="os-no">{o.orderNo}</span>
        <span className="sh-muted">{dateTime(o.createdAt)}</span>
      </div>

      {o.cliqAlias && o.status === "PENDING_PAYMENT" && (
        <section className="os-cliq" aria-labelledby="cliq">
          <h2 id="cliq">خطوة أخيرة: التحويل بكليك</h2>
          <p style={{ margin: 0 }}>حوّلي <b>{jod(o.grandTotal)}</b> إلى اسم كليك التالي، ثم أرسلي صورة التحويل على واتساب مع رقم الطلب.</p>
          <div className="os-alias">
            <code>{o.cliqAlias}</code>
            <button type="button" className="sh-link" onClick={() => copy(o.cliqAlias!)}>{copied ? "تم النسخ" : "نسخ"}</button>
          </div>
          {o.storeWhatsapp && (
            <a className="sh-btn sh-btn-wa" href={whatsapp(o.storeWhatsapp, `${waText}، أرسلت التحويل بكليك`)} target="_blank" rel="noreferrer">
              <WhatsAppIcon className="sh-social-icon" />أرسلي صورة التحويل
            </a>
          )}
          <p className="sh-muted" style={{ margin: 0 }}>نبدأ بتجهيز طلبك بعد تأكيد التحويل.</p>
        </section>
      )}

      <section className="sh-box" aria-labelledby="st">
        <h2 id="st">الحالة: {shopStatus[o.status]}</h2>
        {stopped ? (
          <p className="os-stopped">
            {o.status === "CANCELLED" ? "تم إلغاء هذا الطلب." : "تم إرجاع هذا الطلب."}
          </p>
        ) : (
          <ol className="os-steps" style={{ "--n": flow.length } as React.CSSProperties}>
            {flow.map((s, i) => (
              <li key={s} className={i < reached || (i === reached && s === "DELIVERED") ? "done" : i === reached ? "current" : ""}>
                <span className="dot">{i < reached || (i === reached && s === "DELIVERED") ? <Icon name="check" size={14} /> : i + 1}</span>
                {shopStatus[s]}
              </li>
            ))}
          </ol>
        )}
        {o.status === "SHIPPED" && <p className="sh-muted" style={{ marginBottom: 0 }}>المندوب سيتصل بك على {o.phone} قبل الوصول. عاينيها قبل الدفع.</p>}
      </section>

      <section className="sh-box" aria-labelledby="items">
        <h2 id="items">القطع ({pieces(count)})</h2>
        <div className="cl-list">
          {o.items.map((i, n) => (
            <div key={n} className="cl">
              <Link href={`/p/${i.productId}`} className="cl-img" tabIndex={-1} aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element -- images come from our own storage */}
                {i.imageUrl && <img src={i.imageUrl} alt="" />}
              </Link>
              <div className="cl-body">
                <span className="cl-name">{i.productName}</span>
                <span className="cl-meta"><span>{i.color}</span><span>·</span><span>المقاس {i.size}</span><span>·</span><span>× {i.qty}</span></span>
                <div className="cl-foot"><span /><span className="cl-price">{jod(i.lineTotal)}</span></div>
              </div>
            </div>
          ))}
        </div>
        <div className="sum" style={{ marginTop: 14 }}>
          <div><span>مجموع القطع</span><span className="num">{jod(o.itemsTotal)}</span></div>
          <div><span>التوصيل</span><span className="num">{o.deliveryFee > 0 ? jod(o.deliveryFee) : "مجاني"}</span></div>
          <div className="total"><span>الإجمالي</span><span className="num">{jod(o.grandTotal)}</span></div>
        </div>
        <p className="sh-muted" style={{ marginBottom: 0 }}>{o.paymentMethod === "CLIQ" ? "الدفع: تحويل كليك" : "الدفع: عند الاستلام"}</p>
      </section>

      <section className="sh-box" aria-labelledby="to">
        <h2 id="to">التوصيل إلى</h2>
        <p style={{ margin: 0 }}>{o.customerName} · <span dir="ltr">{o.phone}</span></p>
        <p style={{ margin: 0 }}>{o.governorate} — {o.address}</p>
        {o.notes && <p className="sh-muted" style={{ margin: "6px 0 0" }}>ملاحظاتك: {o.notes}</p>}
      </section>

      <div className="os-actions">
        {o.storeWhatsapp && (
          <a className="sh-btn sh-btn-ghost" href={whatsapp(o.storeWhatsapp, waText)} target="_blank" rel="noreferrer">
            <WhatsAppIcon className="sh-social-icon" />سؤال أو تعديل على الطلب
          </a>
        )}
        <Link href="/" className="sh-btn">متابعة التسوق</Link>
      </div>
      {justPlaced && <p className="sh-muted" style={{ textAlign: "center", margin: 0 }}>احتفظي برقم الطلب لتتبعه من صفحة «تتبع طلبك».</p>}
    </div>
  );
}
