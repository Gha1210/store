import { cookies } from "next/headers";
import { BACKEND_URL } from "./backend";
import type { Customer, ProductPage, ProductView, ShopMeta } from "./shop-types";

/** Customers have their own cookie, so a shop sign-in never mixes with a staff session in the same browser. */
export const SHOP_COOKIE = "shop_token";

/** Public site address, for canonical links, the sitemap and Open Graph. */
export const SITE_URL = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export class NotFoundError extends Error {}

/** Server-side read of the public shop API. Always fresh: stock and prices change during the day. */
export async function shopGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BACKEND_URL}/api/public/${path}`, { cache: "no-store" });
  if (res.status === 404) throw new NotFoundError(path);
  if (!res.ok) throw new Error(`shop ${path}: ${res.status}`);
  return (await res.json()) as T;
}

export const getMeta = () => shopGet<ShopMeta>("meta");

export function getProducts(params: { category?: string; q?: string; sort?: string; page?: number; size?: number }) {
  const qs = new URLSearchParams();
  if (params.category) qs.set("category", params.category);
  if (params.q) qs.set("q", params.q);
  if (params.sort) qs.set("sort", params.sort);
  if (params.page) qs.set("page", String(params.page));
  qs.set("size", String(params.size ?? 24));
  return shopGet<ProductPage>(`products?${qs}`);
}

export const getProduct = (id: string) =>
  /^\d+$/.test(id) ? shopGet<ProductView>(`products/${id}`) : Promise.reject(new NotFoundError(id));

/** The signed-in customer, or null. The backend re-checks the account (blocked ones get null). */
export async function getCustomer(): Promise<Customer | null> {
  const token = (await cookies()).get(SHOP_COOKIE)?.value;
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/api/customer/me`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
    });
    return res.ok ? ((await res.json()) as Customer) : null;
  } catch {
    return null;
  }
}

/** One value from a searchParams entry. */
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
