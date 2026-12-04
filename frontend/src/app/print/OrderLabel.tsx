import type { OrderDetail } from "@/lib/types";
import { dateOnly, dateTime, money } from "@/lib/format";
import { InstagramIcon, WhatsAppIcon } from "./BrandIcons";

/** public/brand/instagram-qr.svg encodes https://www.instagram.com/ayla.stor.jo/ — regenerate it if this changes. */
const STORE_INSTAGRAM = "ayla.stor.jo";

/** One 100x100 mm shipping label: who gets it, what to collect, what is inside. Sale price per item (for partial returns), never wholesale. */
/** `whatsapp` is the store number from Settings; the label leaves the line out when it is empty. */
export default function OrderLabel({ o, whatsapp }: { o: OrderDetail; whatsapp: string | null }) {
  const paid = o.paymentStatus === "PAID";
  const pieces = o.items.reduce((s, i) => s + i.qty, 0);

  // A 100 mm square holds about 4 item rows; past that (notes count as one) the list gets tighter.
  const dense = o.items.length + (o.notes ? 1 : 0) > 4;

  return (
    <article className={`label${dense ? " lb-dense" : ""}`} aria-label={`ملصق الطلب ${o.orderNo}`}>
      <header className="lb-head">
        <div>
          <div className="lb-no">{o.orderNo}</div>
          <div className="lb-small">{dateTime(o.createdAt)}</div>
        </div>
        <div className="lb-brand">
          <figure className="lb-qr">
            {/* eslint-disable-next-line @next/next/no-img-element -- static QR to the Instagram page */}
            <img src="/brand/instagram-qr.svg" alt="رمز QR لصفحة انستغرام" />
            <figcaption dir="ltr"><InstagramIcon className="lb-ig" />{STORE_INSTAGRAM}</figcaption>
          </figure>
          {/* eslint-disable-next-line @next/next/no-img-element -- black logo for the thermal printer */}
          <img className="lb-logo" src="/brand/ayla-lockup-black.png" alt="AYLA Store" />
        </div>
      </header>

      <section>
        <div className="lb-to">
          <div className="lb-name"><span className="lb-label">إلى:</span>{o.customerName}</div>
          <div className="lb-phone">{o.phone}</div>
        </div>
        <div><span className="lb-gov">{o.governorate}</span><span className="lb-address">{o.address}</span></div>
        {o.deliveryDate && <div className="lb-small" style={{ marginTop: ".5mm" }}>موعد التوصيل: {dateOnly(o.deliveryDate)}</div>}
      </section>

      <section className="lb-cod">
        {paid ? (
          <>
            <div className="lb-cod-main">
              <div>
                <div className="lb-cod-title">مدفوع مسبقاً</div>
                <div className="lb-small">لا يُحصَّل أي مبلغ</div>
              </div>
              <div className="lb-cod-amount">0.00 <small>د.أ</small></div>
            </div>
            <div className="lb-refuse">يُسمح للزبونة بمعاينة القطع قبل الاستلام</div>
          </>
        ) : (
          <>
            <div className="lb-cod-main">
              <div>
                <div className="lb-cod-title">المبلغ المطلوب تحصيله</div>
                <div className="lb-small">القطع {money(o.itemsTotal)} + التوصيل {money(o.deliveryFee)}</div>
              </div>
              <div className="lb-cod-amount">{money(o.grandTotal)} <small>د.أ</small></div>
            </div>
            <div className="lb-refuse">
              يُسمح بمعاينة القطع قبل الاستلام، وعند الرفض تدفع أجور التوصيل فقط
              {o.deliveryFee > 0 && ` (${money(o.deliveryFee)} د.أ)`}
            </div>
          </>
        )}
      </section>

      <section>
        <table className="lb-items">
          <thead>
            <tr><th className="q">العدد</th><th>المحتويات ({pieces} {pieces === 1 ? "قطعة" : "قطع"})</th><th className="p">سعر القطعة</th></tr>
          </thead>
          <tbody>
            {o.items.map((i) => (
              <tr key={i.id}>
                <td className="q">{i.qty}×</td>
                <td>{i.productName} <span className="v">{i.color} — <span dir="ltr">{i.size}</span></span></td>
                <td className="p">
                  {money(i.unitSalePrice)}
                  {i.qty > 1 && <div className="v">المجموع {money(i.lineTotal)}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {o.notes && <section className="lb-notes">ملاحظات: {o.notes}</section>}

      <footer className="lb-foot">
        <div className="lb-contact">
          <div className="lb-contact-msg">
            <strong>رأيكِ يهمّنا</strong>
            <span>لأي استفسار أو ملاحظة راسلينا على واتساب</span>
          </div>
          {whatsapp && (
            <div className="lb-contact-no">
              <WhatsAppIcon className="lb-wa-icon" />
              <span dir="ltr">{whatsapp}</span>
            </div>
          )}
        </div>
      </footer>
    </article>
  );
}
