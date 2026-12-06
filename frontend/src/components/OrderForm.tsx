"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { type Area, GOVERNORATES, Option, PaymentMethod, VariantOption, methodLabels } from "@/lib/types";
import { money, toNum } from "@/lib/format";
import Icon from "@/components/Icon";
import { ColorName, Price, SizeTag, Stock } from "@/components/Garment";
import PhoneHistory from "@/components/PhoneHistory";

/** One line on the order. `max` is the stock we may still take (unknown for lines already saved on the order). */
export type Line = {
  variantId: number; productName: string; color: string; size: string; imageUrl: string | null;
  unitPrice: number; qty: number; max?: number;
};
export type OrderValues = {
  customerName: string; phone: string; governorate: string; address: string; deliveryDate: string;
  paymentMethod: PaymentMethod; adCampaignId: string; notes: string; deliveryFee: string;
};
export type OrderBody = Omit<OrderValues, "adCampaignId" | "deliveryDate" | "deliveryFee"> & {
  deliveryDate: string | null; adCampaignId: number | null; deliveryFee: number; items: { variantId: number; qty: number }[];
};

export const emptyValues: OrderValues = {
  customerName: "", phone: "", governorate: GOVERNORATES[0], address: "", deliveryDate: "",
  paymentMethod: "COD", adCampaignId: "", notes: "", deliveryFee: "",
};

type Props = {
  area: Area;
  initialValues?: OrderValues;
  initialLines?: Line[];
  /** Default delivery fee (from settings) for a new order; the user can change it per order. */
  deliveryFee: number;
  campaigns: Option[];
  submitLabel: string;
  onSubmit: (body: OrderBody) => Promise<void>;
  onCancel?: () => void;
};

export default function OrderForm({ area, initialValues = emptyValues, initialLines = [], deliveryFee, campaigns, submitLabel, onSubmit, onCancel }: Props) {
  const [v, setV] = useState<OrderValues>(() => ({
    ...initialValues,
    deliveryFee: initialValues.deliveryFee || (deliveryFee > 0 ? String(deliveryFee) : ""),
  }));
  const [lines, setLines] = useState<Line[]>(initialLines);
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<VariantOption[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (patch: Partial<OrderValues>) => setV((cur) => ({ ...cur, ...patch }));

  // Search pieces as the user types (and show the first ones before they type).
  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      api<VariantOption[]>(`${area}/orders/variant-options?${new URLSearchParams(q.trim() ? { q: q.trim() } : {})}`)
        .then((o) => { if (active) setOptions(o); })
        .catch((e) => { if (active) setError((e as Error).message); });
    }, 250);
    return () => { active = false; clearTimeout(t); };
  }, [q, area]);

  function add(o: VariantOption) {
    setLines((ls) => {
      const found = ls.find((l) => l.variantId === o.variantId);
      if (found) return ls.map((l) => l === found ? { ...l, qty: l.max === undefined ? l.qty + 1 : Math.min(l.qty + 1, l.max) } : l);
      return [...ls, { variantId: o.variantId, productName: o.productName, color: o.color, size: o.size, imageUrl: o.imageUrl, unitPrice: o.salePrice, qty: 1, max: o.stockQty }];
    });
  }
  const setQty = (id: number, qty: number) => setLines((ls) => ls.map((l) => l.variantId === id ? { ...l, qty } : l));
  const remove = (id: number) => setLines((ls) => ls.filter((l) => l.variantId !== id));

  const itemsTotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const pieces = lines.reduce((s, l) => s + l.qty, 0);
  const feeText = v.deliveryFee.trim();
  const fee = toNum(feeText) ?? 0;
  const feeOk = Number.isFinite(fee) && fee >= 0 && fee < 1000;

  async function submit() {
    setError("");
    if (!v.customerName.trim() || !v.phone.trim() || !v.address.trim()) { setError("الاسم والهاتف والعنوان مطلوبة"); return; }
    if (lines.length === 0) { setError("أضف قطعة واحدة على الأقل"); return; }
    if (lines.some((l) => !(l.qty >= 1))) { setError("الكمية يجب أن تكون 1 أو أكثر"); return; }
    if (!feeOk) { setError("رسوم التوصيل يجب أن تكون رقماً صحيحاً (0 أو أكثر)"); return; }
    setBusy(true);
    try {
      await onSubmit({
        ...v,
        deliveryDate: v.deliveryDate || null,
        deliveryFee: Math.round(fee * 100) / 100,
        adCampaignId: v.adCampaignId ? Number(v.adCampaignId) : null,
        items: lines.map((l) => ({ variantId: l.variantId, qty: l.qty })),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card">
        <div className="card-head"><h2>الزبونة</h2></div>
        <div className="form-grid">
          <label className="field">الاسم<input className="input" value={v.customerName} onChange={(e) => set({ customerName: e.target.value })} autoComplete="off" /></label>
          <label className="field">الهاتف<input className="input" value={v.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" dir="ltr" placeholder="07XXXXXXXX" autoComplete="off" /></label>
          {/* new orders only: an existing order's own history would just count itself */}
          {initialLines.length === 0 && <PhoneHistory phone={v.phone} onFill={set} />}
          <label className="field">المحافظة
            <select className="input" value={v.governorate} onChange={(e) => set({ governorate: e.target.value })}>
              {/* keep an old value that is not in the list (e.g. typed by a former version) */}
              {!GOVERNORATES.includes(v.governorate) && <option value={v.governorate}>{v.governorate}</option>}
              {GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label className="field wide">العنوان<textarea className="input" rows={2} value={v.address} onChange={(e) => set({ address: e.target.value })} placeholder="المنطقة، الشارع، أقرب معلم" /></label>
          <label className="field">موعد التوصيل <span className="opt">(اختياري)</span><input className="input" type="date" value={v.deliveryDate} onChange={(e) => set({ deliveryDate: e.target.value })} dir="ltr" /></label>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>القطع</h2>{pieces > 0 && <span className="muted">{pieces} قطعة</span>}</div>
        {lines.length > 0 && (
          <div className="table-wrap" style={{ marginBottom: 18 }}>
            <table className="table stack">
              <thead><tr><th>الموديل</th><th>اللون</th><th>المقاس</th><th>الكمية</th><th>السعر</th><th>المجموع</th><th /></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.variantId} className="row">
                    <td className="full">
                      <span className="product-cell">
                        {l.imageUrl ? <img className="thumb" src={l.imageUrl} alt="" /> : <div className="thumb-empty" />}
                        <span className="name">{l.productName}</span>
                      </span>
                    </td>
                    <td><ColorName name={l.color} /></td>
                    <td><SizeTag size={l.size} /></td>
                    <td data-label="الكمية">
                      <input className="input qty-input" type="number" min={1} max={l.max ?? 99} value={l.qty || ""} dir="ltr"
                             aria-label={`كمية ${l.productName}`}
                             onChange={(e) => setQty(l.variantId, Math.min(Number(e.target.value) || 0, l.max ?? 99))} />
                      {l.max !== undefined && <div className="sub muted">المتوفر {l.max}</div>}
                    </td>
                    <td data-label="السعر"><Price value={l.unitPrice} /></td>
                    <td data-label="المجموع"><Price value={l.unitPrice * l.qty} /></td>
                    <td className="push">
                      <button className="btn btn-small btn-danger" onClick={() => remove(l.variantId)} aria-label={`حذف ${l.productName}`}>حذف</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="add-box">
          <h3>{lines.length ? "إضافة قطعة أخرى" : "اختر القطع"}</h3>
          <label className="search" style={{ maxWidth: "none" }}>
            <Icon name="search" size={18} />
            <input className="input" placeholder="ابحث باسم الموديل أو اللون" aria-label="ابحث عن قطعة" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="picker" role="list">
            {!options ? <div className="loading">جارٍ التحميل...</div> : options.length === 0 ? (
              <div className="muted" style={{ padding: 12 }}>لا توجد قطع مطابقة.</div>
            ) : options.map((o) => {
              const line = lines.find((l) => l.variantId === o.variantId);
              const out = o.stockQty <= 0 || (line?.max !== undefined && line.qty >= line.max);
              return (
                <div key={o.variantId} className="picker-row" role="listitem">
                  {o.imageUrl ? <img className="thumb" src={o.imageUrl} alt="" /> : <div className="thumb-empty" />}
                  <div className="picker-main">
                    <div className="name">{o.productName}{o.productStatus === "HIDDEN" && <span className="pill pill-gray" style={{ marginInlineStart: 6 }}>مخفي</span>}</div>
                    <div className="picker-meta"><ColorName name={o.color} /><SizeTag size={o.size} /><Stock qty={o.stockQty} /></div>
                  </div>
                  <Price value={o.salePrice} />
                  <button className="btn btn-small" disabled={out} onClick={() => add(o)}>
                    {line ? `+1 (${line.qty})` : "إضافة"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>الدفع والملاحظات</h2></div>
        <div className="toolbar" role="radiogroup" aria-label="طريقة الدفع" style={{ marginBottom: 16 }}>
          {(Object.keys(methodLabels) as PaymentMethod[]).map((m) => (
            <label key={m} className="check">
              <input type="radio" name="paymentMethod" checked={v.paymentMethod === m} onChange={() => set({ paymentMethod: m })} />
              {methodLabels[m]}
            </label>
          ))}
        </div>
        <div className="form-grid">
          {campaigns.length > 0 && (
            <label className="field">الحملة الإعلانية <span className="opt">(اختياري)</span>
              <select className="input" value={v.adCampaignId} onChange={(e) => set({ adCampaignId: e.target.value })}>
                <option value="">بدون</option>
                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
          <label className="field">رسوم التوصيل على الزبونة (د.أ)
            <input className="input" value={v.deliveryFee} onChange={(e) => set({ deliveryFee: e.target.value })}
                   inputMode="decimal" dir="ltr" placeholder="0.00" autoComplete="off" />
          </label>
          <label className="field wide">ملاحظات <span className="opt">(اختياري)</span><textarea className="input" rows={2} value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
        </div>

        <dl className="totals">
          <div><dt>مجموع القطع</dt><dd>{money(itemsTotal)} <small>د.أ</small></dd></div>
          <div><dt>التوصيل</dt><dd>{money(feeOk ? fee : 0)} <small>د.أ</small></dd></div>
          <div className="grand"><dt>المطلوب من الزبونة</dt><dd>{money(itemsTotal + (feeOk ? fee : 0))} <small>د.أ</small></dd></div>
        </dl>
        {v.paymentMethod === "CLIQ" && <p className="muted" style={{ margin: "8px 0 0" }}>طلب كليك يبدأ «بانتظار الدفع» ولا يُجهَّز حتى تأكيد التحويل.</p>}

        {error && <div className="error" role="alert" style={{ marginTop: 16 }}>{error}</div>}
        <div className="form-actions">
          <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? "جارٍ الحفظ..." : submitLabel}</button>
          {onCancel && <button className="btn" onClick={onCancel} disabled={busy}>إلغاء</button>}
        </div>
      </section>
    </>
  );
}
