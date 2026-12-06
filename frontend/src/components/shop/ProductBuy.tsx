"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import Icon from "@/components/Icon";
import { WhatsAppIcon } from "@/app/print/BrandIcons";
import { cart, MAX_QTY, useCart } from "@/lib/cart";
import { swatchFor } from "@/lib/colors";
import { whatsapp } from "@/lib/format";
import { jod, type ProductView } from "@/lib/shop-types";

/** Gallery + colour, size and quantity pickers + "add to bag". */
export default function ProductBuy({ p, deliveryFee, storeWhatsapp }: {
  p: ProductView; deliveryFee: number; storeWhatsapp: string | null;
}) {
  const colors = useMemo(() => [...new Set(p.variants.map((v) => v.color))], [p.variants]);
  const colorInStock = (c: string) => p.variants.some((v) => v.color === c && v.available > 0);
  const [color, setColor] = useState(() => colors.find(colorInStock) ?? colors[0] ?? "");
  const sizes = p.variants.filter((v) => v.color === color);
  const [variantId, setVariantId] = useState<number | null>(() => {
    const inStock = p.variants.filter((v) => v.color === color && v.available > 0);
    return inStock.length === 1 ? inStock[0].id : null;   // one size left: pick it for her
  });
  const variant = p.variants.find((v) => v.id === variantId) ?? null;
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [needSize, setNeedSize] = useState(false);
  const inBag = useCart().find((l) => l.variantId === variantId)?.qty ?? 0;
  const room = variant ? Math.min(variant.available, MAX_QTY) - inBag : 0;

  // pictures for the chosen colour first, then pictures shared by every colour
  const images = useMemo(() => {
    const own = p.images.filter((i) => i.color === color);
    const shared = p.images.filter((i) => !i.color);
    const list = own.length + shared.length > 0 ? [...own, ...shared] : p.images;
    return list.length ? list : [];
  }, [p.images, color]);
  const [shown, setShown] = useState(0);
  const main = images[Math.min(shown, images.length - 1)];

  function pickColor(c: string) {
    setColor(c); setShown(0); setAdded(false); setQty(1);
    const inStock = p.variants.filter((v) => v.color === c && v.available > 0);
    setVariantId(inStock.length === 1 ? inStock[0].id : null);
  }

  function add() {
    if (!variant) { setNeedSize(true); return; }
    if (room <= 0) return;
    const take = Math.min(qty, room);
    cart.add({
      variantId: variant.id, productId: p.id, name: p.name, color: variant.color, size: variant.size,
      price: p.salePrice, imageUrl: main?.url ?? p.images[0]?.url ?? null, qty: take,
    }, Math.min(variant.available, MAX_QTY));
    setAdded(true); setQty(1);
  }

  return (
    <div className="pd">
      <div className="pd-gallery">
        <div className="pd-main">
          {/* eslint-disable-next-line @next/next/no-img-element -- images come from our own storage */}
          {main ? <img src={main.url} alt={`${p.name}${color ? ` — ${color}` : ""}`} /> : <span className="pc-noimg">AYLA</span>}
        </div>
        {images.length > 1 && (
          <div className="pd-thumbs">
            {images.map((im, i) => (
              <button key={im.url + i} aria-current={i === shown ? "true" : undefined} aria-label={`صورة ${i + 1}`} onClick={() => setShown(i)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={im.url} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="pd-info">
        <div>
          <span className="pd-cat">{p.category.name}</span>
          <h1>{p.name}</h1>
          <div className="pd-price">{jod(p.salePrice)}</div>
        </div>

        {!p.inStock ? (
          <div className="sh-note">
            نفدت كل المقاسات من هذا الموديل حالياً.
            {storeWhatsapp && <> <a className="sh-link" href={whatsapp(storeWhatsapp, `مرحباً، هل سيتوفر ${p.name} مرة أخرى؟`)} target="_blank" rel="noreferrer">اسألينا على واتساب</a> عن موعد توفره.</>}
          </div>
        ) : (
          <>
            {colors.length > 0 && (
              <div>
                <div className="opt-label">اللون <span>{color}</span></div>
                <div className="opt-row" role="group" aria-label="اللون">
                  {colors.map((c) => {
                    const hex = swatchFor(c);
                    return (
                      <button key={c} type="button" className="opt" aria-pressed={c === color} onClick={() => pickColor(c)}
                              disabled={!colorInStock(c)} title={colorInStock(c) ? c : `${c}: نفد`}>
                        <span className={hex ? "dot" : "dot unknown"} style={hex ? { background: hex } : undefined} />{c}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <div className="opt-label">المقاس {variant && <span>{variant.size}</span>}</div>
              <div className="opt-row" role="group" aria-label="المقاس">
                {sizes.map((v) => (
                  <button key={v.id} type="button" className="opt" aria-pressed={v.id === variantId} disabled={v.available === 0}
                          onClick={() => { setVariantId(v.id); setNeedSize(false); setAdded(false); setQty(1); }}>
                    {v.size}
                  </button>
                ))}
              </div>
              {needSize && !variant && <p className="cl-warn" role="alert" style={{ margin: "8px 0 0" }}>اختاري المقاس أولاً</p>}
              {variant?.lowStock && <p className="pd-low" style={{ margin: "8px 0 0" }}>باقي {variant.available === 1 ? "قطعة واحدة" : `${variant.available} قطع`} فقط من هذا المقاس</p>}
            </div>

            <div className="pd-buy">
              <div className="qty" aria-label="الكمية">
                <button type="button" aria-label="زيادة" onClick={() => setQty((q) => q + 1)} disabled={!variant || qty >= room}><Icon name="plus" size={18} /></button>
                <output aria-live="polite">{qty}</output>
                <button type="button" aria-label="إنقاص" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1}><Icon name="minus" size={18} /></button>
              </div>
              <button className="sh-btn" onClick={add} disabled={variant !== null && room <= 0}>
                <Icon name="bag" size={20} />{variant && room <= 0 ? "كل المتوفر في سلتك" : "أضيفي للسلة"}
              </button>
            </div>

            {added && (
              <div className="sh-ok pd-added" role="status">
                <span>أُضيفت للسلة</span>
                <Link href="/cart" className="sh-link">عرض السلة وإتمام الطلب</Link>
              </div>
            )}
          </>
        )}

        {p.description && <p className="pd-desc">{p.description}</p>}

        <div className="pd-perks">
          <div><Icon name="truck" size={20} />توصيل لكل محافظات الأردن{deliveryFee > 0 ? ` (${jod(deliveryFee)})` : ""}</div>
          <div><Icon name="eye" size={20} />عاينيها عند الاستلام قبل ما تدفعي</div>
          {storeWhatsapp && (
            <div>
              <WhatsAppIcon className="sh-social-icon" />
              <a className="sh-link" href={whatsapp(storeWhatsapp, `مرحباً، عندي سؤال عن ${p.name}`)} target="_blank" rel="noreferrer">عندك سؤال عن المقاس؟ راسلينا</a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
