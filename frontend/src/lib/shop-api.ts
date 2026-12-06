// Browser-side calls for the storefront. They go through /api/shop, which adds the customer's cookie token.
export class ShopError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function shopApi<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/shop/${path}`, {
      method: init?.method ?? (init?.body === undefined ? "GET" : "POST"),
      headers: { "Content-Type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ShopError("تعذر الاتصال. تأكدي من الإنترنت وحاولي مجدداً", 0);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ShopError(data?.error ?? "حدث خطأ غير متوقع", res.status);
  return data as T;
}

export async function shopAuth(action: "login" | "register" | "logout", body?: unknown): Promise<{ fullName?: string }> {
  const res = await fetch(`/api/shop-auth/${action}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ShopError(data.error ?? "حدث خطأ غير متوقع", res.status);
  return data;
}
