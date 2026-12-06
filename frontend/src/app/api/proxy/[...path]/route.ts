import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { BACKEND_URL, TOKEN_COOKIE } from "@/lib/backend";

// Browser code calls /api/proxy/<backend path>; this adds the token from the cookie
// and forwards to the Spring Boot backend. The backend still enforces every role rule.
async function handler(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const search = new URL(req.url).search;
  const hasBody = !["GET", "HEAD"].includes(req.method);
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/api/${path.join("/")}${search}`, {
      method: req.method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": req.headers.get("content-type") ?? "application/json",
      },
      // raw bytes, not text: image uploads (multipart) must reach the backend unchanged
      body: hasBody ? await req.arrayBuffer() : undefined,
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "Backend unreachable" }, { status: 502 });
  }
  const noBody = res.status === 204 || res.status === 304;
  const headers: Record<string, string> = { "Content-Type": res.headers.get("content-type") ?? "application/json" };
  const disposition = res.headers.get("content-disposition");   // spreadsheet downloads keep their file name
  if (disposition) headers["Content-Disposition"] = disposition;
  // bytes, not text: decoding as text would drop the BOM that tells Excel the CSV is UTF-8 (Arabic)
  return new NextResponse(noBody ? null : await res.arrayBuffer(), { status: res.status, headers });
}

export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE };
