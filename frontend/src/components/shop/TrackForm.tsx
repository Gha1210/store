"use client";

import { useEffect, useState } from "react";
import { shopApi } from "@/lib/shop-api";
import type { ShopOrder } from "@/lib/shop-types";
import OrderStatusView from "./OrderStatusView";
import { lastOrderKey } from "./CheckoutForm";

/**
 * Finds an order by its number + the phone on it. Right after checkout the order is already in this tab's
 * sessionStorage, so the confirmation shows without asking for anything.
 */
export default function TrackForm({ initialNo = "", fromCheckout = false }: { initialNo?: string; fromCheckout?: boolean }) {
  const [orderNo, setOrderNo] = useState(initialNo);
  const [phone, setPhone] = useState("");
  const [order, setOrder] = useState<ShopOrder | null>(null);
  const [justPlaced, setJustPlaced] = useState(false);
  const [ready, setReady] = useState(!fromCheckout);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!fromCheckout) return;
    let saved: string | null = null;
    try { saved = sessionStorage.getItem(lastOrderKey(initialNo)); } catch { /* storage off */ }
    if (saved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of this tab's storage
      setOrder(JSON.parse(saved)); setJustPlaced(true); setReady(true);
      return;
    }
    // a signed-in customer can open her own order without the phone; anyone else is asked for it
    shopApi<ShopOrder>(`customer/orders/${encodeURIComponent(initialNo)}`)
      .then(setOrder)
      .catch(() => {})
      .finally(() => setReady(true));
  }, [fromCheckout, initialNo]);

  async function find(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      setOrder(await shopApi<ShopOrder>("public/orders/track", { body: { orderNo: orderNo.trim(), phone: phone.trim() } }));
      setJustPlaced(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <div className="sh-empty"><p>جارٍ التحميل...</p></div>;
  if (order) return <OrderStatusView o={order} justPlaced={justPlaced} />;

  return (
    <div className="sh-narrow">
      <div className="sh-pagehead">
        <h1>تتبع طلبك</h1>
        <p>اكتبي رقم الطلب ورقم الهاتف الذي طلبتِ به.</p>
      </div>
      <form className="sh-box sh-fields" onSubmit={find}>
        <label className="sh-field">رقم الطلب
          <input className="sh-input" required maxLength={20} dir="ltr" placeholder="A-261206-001" autoCapitalize="characters"
                 value={orderNo} onChange={(e) => setOrderNo(e.target.value)} />
        </label>
        <label className="sh-field">رقم الهاتف
          <input className="sh-input" required maxLength={20} type="tel" inputMode="tel" dir="ltr" placeholder="07XXXXXXXX" autoComplete="tel"
                 value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        {error && <div className="sh-error" role="alert">{error}</div>}
        <button className="sh-btn" type="submit" disabled={busy}>{busy ? "جارٍ البحث..." : "عرض الطلب"}</button>
      </form>
    </div>
  );
}
