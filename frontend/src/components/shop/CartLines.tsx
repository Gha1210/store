"use client";

import Link from "next/link";
import Icon from "@/components/Icon";
import { cart, MAX_QTY, type CartLine } from "@/lib/cart";
import { jod } from "@/lib/shop-types";
import type { LineIssue } from "./useCheckedCart";

/** The bag's pieces; editable on the cart page, read-only in the checkout summary. */
export default function CartLines({ lines, issues = [], editable = false }: {
  lines: CartLine[]; issues?: LineIssue[]; editable?: boolean;
}) {
  return (
    <div className="cl-list">
      {lines.map((l) => {
        const issue = issues.find((i) => i.variantId === l.variantId);
        return (
          <div key={l.variantId} className="cl">
            <Link href={`/p/${l.productId}`} className="cl-img" tabIndex={-1} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element -- images come from our own storage */}
              {l.imageUrl && <img src={l.imageUrl} alt="" />}
            </Link>
            <div className="cl-body">
              <Link href={`/p/${l.productId}`} className="cl-name">{l.name}</Link>
              <span className="cl-meta"><span>{l.color}</span><span>·</span><span>المقاس {l.size}</span>{!editable && <><span>·</span><span>× {l.qty}</span></>}</span>
              {issue && (
                <span className="cl-warn" role="alert">
                  {issue.available === 0 ? "نفدت الكمية. احذفيها لإتمام الطلب." : `المتوفر ${issue.available} فقط. خفّضي الكمية.`}
                </span>
              )}
              <div className="cl-foot">
                {editable ? (
                  <div className="qty" aria-label={`كمية ${l.name}`}>
                    <button type="button" aria-label="زيادة" disabled={l.qty >= MAX_QTY} onClick={() => cart.setQty(l.variantId, l.qty + 1)}><Icon name="plus" size={16} /></button>
                    <output aria-live="polite">{l.qty}</output>
                    <button type="button" aria-label={l.qty === 1 ? "حذف" : "إنقاص"} onClick={() => cart.setQty(l.variantId, l.qty - 1)}><Icon name="minus" size={16} /></button>
                  </div>
                ) : <span />}
                <span className="cl-price">{jod(l.price * l.qty)}</span>
              </div>
              {editable && <button type="button" className="cl-remove" onClick={() => cart.setQty(l.variantId, 0)} style={{ alignSelf: "flex-start" }}>حذف</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
