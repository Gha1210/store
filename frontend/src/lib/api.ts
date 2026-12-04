// Browser-side helper: all calls go through /api/proxy, which adds the login token from the cookie.
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  // For FormData the browser must set Content-Type itself (it adds the multipart boundary).
  const isForm = init?.body instanceof FormData;
  const res = await fetch(`/api/proxy/${path}`, {
    ...init,
    headers: { ...(isForm ? {} : { "Content-Type": "application/json" }), ...(init?.headers ?? {}) },
  });
  if (res.status === 401) {
    window.location.href = "/login";
    throw new Error("انتهت الجلسة، سجّل الدخول من جديد");
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.error ?? "حدث خطأ غير متوقع");
  return data as T;
}

export const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });
