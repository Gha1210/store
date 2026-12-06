import { NextResponse } from "next/server";
import { BACKEND_URL } from "@/lib/backend";
import { SHOP_COOKIE } from "@/lib/shop-server";

// Customer sign-in, sign-up and sign-out. The token lives in an httpOnly cookie that page scripts cannot read.
export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;

  if (action === "logout") {
    const out = NextResponse.json({ ok: true });
    out.cookies.delete(SHOP_COOKIE);
    return out;
  }
  if (action !== "login" && action !== "register") {
    return NextResponse.json({ error: "غير موجود" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const payload = action === "login"
    ? { phone: body.phone, password: body.password }
    : { fullName: body.fullName, phone: body.phone, password: body.password };
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/api/${action === "login" ? "auth/login" : "public/register"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    return NextResponse.json({ error: "تعذر الاتصال بالمتجر، حاولي بعد قليل" }, { status: 502 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallback = action === "login" ? "رقم الهاتف أو كلمة السر غير صحيحة" : "تعذر إنشاء الحساب";
    const error = action === "login" && res.status === 401 ? fallback
      // the backend's blocked-account text is written for employees ("ask the admin")
      : action === "login" && res.status === 403 ? "لا يمكن الدخول بهذا الحساب حالياً. تواصلي معنا على واتساب."
      // the backend writes to staff ("حاول"); the shop speaks to women
      : action === "login" && res.status === 429 ? String(data.error ?? "محاولات كثيرة. حاولي لاحقاً.").replace("حاول بعد", "حاولي بعد")
      : data.error ?? fallback;
    return NextResponse.json({ error }, { status: res.status });
  }
  if (data.role !== "CUSTOMER") {
    // staff accounts sign in on /login; never give them a shop cookie
    return NextResponse.json({ error: "هذا حساب لفريق المتجر. ادخلي من صفحة الفريق." }, { status: 403 });
  }
  const out = NextResponse.json({ fullName: data.fullName });
  out.cookies.set(SHOP_COOKIE, data.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,   // the backend token lasts 12 hours too
  });
  return out;
}
