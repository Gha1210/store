import { NextResponse } from "next/server";
import { BACKEND_URL, TOKEN_COOKIE } from "@/lib/backend";

// The token is stored in an httpOnly cookie, so page scripts can never read it.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: body.phone, password: body.password }),
    });
  } catch {
    return NextResponse.json({ error: "تعذر الاتصال بالخادم" }, { status: 502 });
  }
  if (res.status === 403) {
    // right password, blocked account: show the backend's "ask the admin" message
    const err = await res.json().catch(() => ({}));
    return NextResponse.json({ error: err.error ?? "حسابك موقوف حالياً. تواصل مع المدير." }, { status: 403 });
  }
  if (res.status === 429) {
    // too many wrong passwords for this phone: the backend says how long to wait
    const err = await res.json().catch(() => ({}));
    return NextResponse.json({ error: err.error ?? "محاولات دخول خاطئة كثيرة. حاول لاحقاً." }, { status: 429 });
  }
  if (!res.ok) {
    return NextResponse.json({ error: "رقم الهاتف أو كلمة السر غير صحيحة" }, { status: 401 });
  }
  const data = await res.json();
  // Admins and employees share this page; customers will log in on the storefront (Step 8).
  if (data.role !== "ADMIN" && data.role !== "EMPLOYEE") {
    return NextResponse.json({ error: "هذه اللوحة لفريق المتجر فقط" }, { status: 403 });
  }
  const out = NextResponse.json({ fullName: data.fullName, role: data.role });
  out.cookies.set(TOKEN_COOKIE, data.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return out;
}
