import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { BACKEND_URL } from "@/lib/backend";
import { SHOP_COOKIE } from "@/lib/shop-server";

// Storefront browser code calls /api/shop/public/... or /api/shop/customer/...; this forwards to the backend
// with the customer's token when there is one. Nothing outside those two areas can be reached through here.
async function handler(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const allowed = path[0] === "public" || path[0] === "customer"
    || (path.join("/") === "auth/password" && req.method === "POST" && Boolean((await cookies()).get(SHOP_COOKIE)));
  if (!allowed) {
    return NextResponse.json({ error: "غير موجود" }, { status: 404 });
  }
  const token = (await cookies()).get(SHOP_COOKIE)?.value;
  const search = new URL(req.url).search;
  const hasBody = !["GET", "HEAD"].includes(req.method);
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/api/${path.map(encodeURIComponent).join("/")}${search}`, {
      method: req.method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "Content-Type": "application/json",
      },
      body: hasBody ? await req.text() : undefined,
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "تعذر الاتصال بالمتجر، حاولي بعد قليل" }, { status: 502 });
  }
  const out = new NextResponse(res.status === 204 ? null : await res.text(), {
    status: res.status,
    headers: { "Content-Type": res.headers.get("content-type") ?? "application/json" },
  });
  // an expired or blocked account: forget the token so the shop keeps working as a guest
  if (res.status === 401 && token) out.cookies.delete(SHOP_COOKIE);
  return out;
}

export { handler as GET, handler as POST, handler as PUT };
