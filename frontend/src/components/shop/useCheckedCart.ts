"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cart, MAX_QTY, useCart, type CartLine } from "@/lib/cart";
import { shopApi, ShopError } from "@/lib/shop-api";
import type { ProductView } from "@/lib/shop-types";

/** A line asking for more than is left (available 0 = sold out). */
export type LineIssue = { variantId: number; available: number };

/**
 * The bag, checked against the shop once when the page opens: prices are refreshed, pieces that are gone are
 * removed, and quantities above what is left are flagged. The customer sees every change before ordering.
 */
export function useCheckedCart() {
  const lines = useCart();
  // false during the server render and hydration, when the saved bag is not visible yet
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const [done, setDone] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [issues, setIssues] = useState<LineIssue[]>([]);
  const checked = useRef(false);

  useEffect(() => {
    if (!hydrated || checked.current || lines.length === 0) return;
    checked.current = true;

    (async () => {
      const ids = [...new Set(lines.map((l) => l.productId))];
      const found = new Map<number, ProductView | null>();
      await Promise.all(ids.map(async (id) => {
        try { found.set(id, await shopApi<ProductView>(`public/products/${id}`)); }
        catch (e) { if (e instanceof ShopError && e.status === 404) found.set(id, null); }   // network errors: keep as is
      }));

      const nextNotes: string[] = [];
      const nextIssues: LineIssue[] = [];
      const next: CartLine[] = [];
      for (const l of lines) {
        if (!found.has(l.productId)) { next.push(l); continue; }
        const p = found.get(l.productId);
        const v = p?.variants.find((x) => x.id === l.variantId);
        if (!p || !v) { nextNotes.push(`«${l.name}» (${l.color} / ${l.size}) لم تعد متوفرة وأُزيلت من السلة.`); continue; }
        let line = l;
        if (p.salePrice !== l.price) {
          nextNotes.push(`تغيّر سعر «${l.name}» من ${l.price.toFixed(2)} إلى ${p.salePrice.toFixed(2)} د.أ.`);
          line = { ...line, price: p.salePrice };
        }
        if (l.qty > v.available) nextIssues.push({ variantId: l.variantId, available: v.available });
        next.push({ ...line, qty: Math.min(line.qty, MAX_QTY) });
      }
      if (JSON.stringify(next) !== JSON.stringify(lines)) cart.replace(next);
      setNotes(nextNotes);
      setIssues(nextIssues);
      setDone(true);
    })();
  }, [hydrated, lines]);

  // an issue goes away once the customer fixes that line
  const live = issues.filter((i) => {
    const l = lines.find((x) => x.variantId === i.variantId);
    return l !== undefined && l.qty > i.available;
  });

  const checking = !hydrated || (lines.length > 0 && !done);
  return { lines, checking, notes, issues: live, blocked: live.length > 0 };
}

const noop = () => () => {};
