"use client";
// The shopping bag lives in the browser (localStorage), so guests keep it between visits without an account.
// Prices here are only what the customer saw; the backend prices the order again and refuses it if they moved.
import { useSyncExternalStore } from "react";

export type CartLine = {
  variantId: number; productId: number; name: string; color: string; size: string;
  price: number; imageUrl: string | null; qty: number;
};

export const MAX_QTY = 10;
export const CART_KEY = "ayla_cart_v1";
const KEY = CART_KEY;
const EMPTY: CartLine[] = [];

// ---------------------------------------------------------------- pure helpers (unit-tested)

export function addLine(lines: CartLine[], line: CartLine, limit = MAX_QTY): CartLine[] {
  const found = lines.find((l) => l.variantId === line.variantId);
  if (!found) return [...lines, { ...line, qty: Math.min(line.qty, limit) }];
  return lines.map((l) => l.variantId === line.variantId
    ? { ...l, ...line, qty: Math.min(l.qty + line.qty, limit) } : l);
}

export function setQty(lines: CartLine[], variantId: number, qty: number): CartLine[] {
  if (qty <= 0) return lines.filter((l) => l.variantId !== variantId);
  return lines.map((l) => l.variantId === variantId ? { ...l, qty: Math.min(qty, MAX_QTY) } : l);
}

export const itemCount = (lines: CartLine[]) => lines.reduce((s, l) => s + l.qty, 0);

/** Rounded to fils, so 3 × 4.10 is 12.30 and not 12.299999. */
export const itemsTotal = (lines: CartLine[]) =>
  Math.round(lines.reduce((s, l) => s + l.price * l.qty, 0) * 100) / 100;

/** Anything malformed in storage (old format, edited by hand) is dropped rather than crashing the shop. */
export function parse(raw: string | null): CartLine[] {
  if (!raw) return EMPTY;
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return EMPTY;
    return v.filter((l) => l && Number.isInteger(l.variantId) && Number.isInteger(l.qty) && l.qty > 0
      && typeof l.name === "string" && typeof l.price === "number")
      .map((l) => ({ ...l, qty: Math.min(l.qty, MAX_QTY) }));
  } catch {
    return EMPTY;
  }
}

// ---------------------------------------------------------------- the store

let cache: { raw: string | null; lines: CartLine[] } = { raw: null, lines: EMPTY };
const listeners = new Set<() => void>();

function read(): CartLine[] {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* private mode: the bag lasts for this page only */ }
  if (raw !== cache.raw) cache = { raw, lines: parse(raw) };
  return cache.lines;
}

function write(lines: CartLine[]) {
  const raw = JSON.stringify(lines);
  try { localStorage.setItem(KEY, raw); } catch { /* ignore */ }
  cache = { raw, lines };
  listeners.forEach((f) => f());
}

function subscribe(f: () => void) {
  listeners.add(f);
  // another tab changed the bag
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) f(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(f); window.removeEventListener("storage", onStorage); };
}

/** The bag; empty during the server render and the first paint, then the saved one. */
export function useCart(): CartLine[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export const cart = {
  add: (line: CartLine, limit?: number) => write(addLine(read(), line, limit)),
  setQty: (variantId: number, qty: number) => write(setQty(read(), variantId, qty)),
  replace: (lines: CartLine[]) => write(lines),
  clear: () => write(EMPTY),
};
