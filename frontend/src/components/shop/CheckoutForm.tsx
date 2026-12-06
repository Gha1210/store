"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cart, itemsTotal } from "@/lib/cart";
import { shopApi } from "@/lib/shop-api";
import { jod, type Customer, type ShopMeta, type ShopOrder } from "@/lib/shop-types";
import CartLines from "./CartLines";
import { useCheckedCart } from "./useCheckedCart";

/** Saved on this device only, so a returning guest doesn't type her address again. */
const CONTACT_KEY = "ayla_contact_v1";
export const lastOrderKey = (orderNo: string) => `ayla_order_${orderNo}`;

type Form = { customerName: string; phone: string; governorate: string; address: string; notes: string; paymentMethod: "COD" | "CLIQ" };

export default function CheckoutForm({ meta, customer }: { meta: ShopMeta; customer: Customer | null }) {
  const router = useRouter();
  const { lines, checking, notes, issues, blocked } = useCheckedCart();
  const [f, setF] = useState<Form>({
    customerName: customer?.fullName ?? "", phone: customer?.phone ?? "", governorate: "", address: "", notes: "", paymentMethod: "COD",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [placed, setPlaced] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CONTACT_KEY) ?? "null");
      if (saved && typeof saved === "object") {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from this device's storage
        setF((x) => ({
          ...x,
          customerName: x.customerName || String(saved.customerName ?? ""),
          phone: x.phone || String(saved.phone ?? ""),
          governorate: String(saved.governorate ?? ""),
          address: String(saved.address ?? ""),
        }));
      }
    } catch { /* nothing saved */ }
  }, []);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });

  const total = itemsTotal(lines);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.governorate) { setError("اختاري المحافظة"); return; }
    setBusy(true); setError("");
    try {
      const order = await shopApi<ShopOrder>("public/orders", {
        body: {
          ...f, notes: f.notes.trim() || null,
          items: lines.map((l) => ({ variantId: l.variantId, qty: l.qty })),
          expectedItemsTotal: total,
        },
      });
      try {
        localStorage.setItem(CONTACT_KEY, JSON.stringify({ customerName: f.customerName, phone: f.phone, governorate: f.governorate, address: f.address }));
        sessionStorage.setItem(lastOrderKey(order.orderNo), JSON.stringify(order));
      } catch { /* storage off: the order page asks for the phone instead */ }
      setPlaced(true);
      cart.clear();
      router.replace(`/order/${order.orderNo}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (placed) return <div className="sh-empty"><p>جارٍ فتح طلبك...</p></div>;

  if (!checking && lines.length === 0) {
    return (
      <div className="sh-empty">
        <h1>سلتك فارغة</h1>
        <Link href="/" className="sh-btn">تسوّقي الآن</Link>
      </div>
    );
  }

  return (
    <>
      <nav className="sh-crumbs" aria-label="المسار"><Link href="/cart">السلة</Link><span>/</span><span>إتمام الطلب</span></nav>
      <div className="sh-pagehead"><h1>إتمام الطلب</h1></div>
      <form className="sh-two" onSubmit={submit}>
        <div className="sh-stack">
          {!customer && (
            <p className="sh-note" style={{ margin: 0 }}>
              تطلبين كضيفة. <Link href="/account?next=/checkout" className="sh-link">سجّلي الدخول</Link> إذا بدك تتابعي طلباتك من حسابك.
            </p>
          )}
          <section className="sh-box" aria-labelledby="addr">
            <h2 id="addr">بيانات التوصيل</h2>
            <div className="sh-fields">
              <label className="sh-field">الاسم
                <input className="sh-input" required maxLength={120} autoComplete="name" value={f.customerName} onChange={set("customerName")} />
              </label>
              <label className="sh-field">رقم الهاتف
                <input className="sh-input" required maxLength={20} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="07XXXXXXXX"
                       value={f.phone} onChange={set("phone")} />
                <span className="hint">يتصل فيك المندوب على هذا الرقم.</span>
              </label>
              <label className="sh-field">المحافظة
                <select className="sh-select" required value={f.governorate} onChange={set("governorate")}>
                  <option value="" disabled>اختاري المحافظة</option>
                  {meta.governorates.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </label>
              <label className="sh-field">العنوان بالتفصيل
                <textarea className="sh-textarea" required maxLength={500} autoComplete="street-address" placeholder="المنطقة، الشارع، أقرب معلم، رقم العمارة"
                          value={f.address} onChange={set("address")} />
              </label>
              <label className="sh-field">ملاحظات <span className="hint">(اختياري)</span>
                <input className="sh-input" maxLength={1000} placeholder="مثلاً: اتصلوا قبل الوصول" value={f.notes} onChange={set("notes")} />
              </label>
            </div>
          </section>

          <section className="sh-box" aria-labelledby="pay">
            <h2 id="pay">طريقة الدفع</h2>
            <div className="pay-opts" role="radiogroup" aria-labelledby="pay">
              <label className="pay">
                <input type="radio" name="pay" checked={f.paymentMethod === "COD"} onChange={() => setF({ ...f, paymentMethod: "COD" })} />
                <span><b>الدفع عند الاستلام</b><span>ادفعي للمندوب بعد ما تعايني القطع.</span></span>
              </label>
              {meta.cliqAlias && (
                <label className="pay">
                  <input type="radio" name="pay" checked={f.paymentMethod === "CLIQ"} onChange={() => setF({ ...f, paymentMethod: "CLIQ" })} />
                  <span><b>تحويل كليك (CliQ)</b><span>نعطيك اسم كليك بعد الطلب، ونجهّز طلبك بعد وصول التحويل.</span></span>
                </label>
              )}
            </div>
          </section>
        </div>

        <aside className="sh-box sh-sticky" aria-label="ملخص الطلب">
          <h2>طلبك</h2>
          {notes.length > 0 && <div className="sh-note" role="status" style={{ marginBottom: 12 }}>{notes.map((n) => <div key={n}>{n}</div>)}</div>}
          {checking && lines.length === 0 ? <p className="sh-muted">جارٍ التحميل...</p> : <CartLines lines={lines} issues={issues} />}
          <div className="sum" style={{ marginTop: 14 }}>
            <div><span>مجموع القطع</span><span className="num">{jod(total)}</span></div>
            <div><span>التوصيل</span><span className="num">{meta.deliveryFee > 0 ? jod(meta.deliveryFee) : "مجاني"}</span></div>
            <div className="total"><span>الإجمالي</span><span className="num">{jod(total + meta.deliveryFee)}</span></div>
          </div>
          {error && <div className="sh-error" role="alert" style={{ marginTop: 14 }}>{error}</div>}
          {blocked && <p className="cl-warn" style={{ marginTop: 10 }}>بعض القطع لم تعد متوفرة بهذه الكمية. <Link href="/cart" className="sh-link">عدّلي السلة</Link></p>}
          <button className="sh-btn sh-btn-block" type="submit" disabled={busy || checking || blocked || lines.length === 0} style={{ marginTop: 14 }}>
            {busy ? "جارٍ إرسال الطلب..." : `تأكيد الطلب · ${jod(total + meta.deliveryFee)}`}
          </button>
          <p className="sh-muted" style={{ marginBottom: 0 }}>بتأكيد الطلب نحجز القطع لك ونتواصل معك للتوصيل.</p>
        </aside>
      </form>
    </>
  );
}
