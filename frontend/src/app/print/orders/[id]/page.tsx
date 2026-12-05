import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { BACKEND_URL, TOKEN_COOKIE } from "@/lib/backend";
import type { OrderDetail, OrderMeta } from "@/lib/types";
import AutoPrint from "../../AutoPrint";
import OrderLabel from "../../OrderLabel";
import "../../label.css";

export const metadata = { title: "ملصق الطلب" };

/** Shipping label for the parcel: who gets it, what to collect, what is inside. No wholesale prices. */
export default async function PrintOrderLabel({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || (session.role !== "ADMIN" && session.role !== "EMPLOYEE")) redirect("/login");
  // Packing is shared work: both roles print. The staff API answers both and never carries costs.
  const area = session.role === "ADMIN" ? "admin" : "staff";
  const { id } = await params;
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  const res = await fetch(`${BACKEND_URL}/api/staff/orders/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 404 || res.status === 400) notFound();
  if (!res.ok) throw new Error("تعذّر تحميل الطلب");
  const o = (await res.json()) as OrderDetail;
  const metaRes = await fetch(`${BACKEND_URL}/api/staff/orders/meta`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const storeWhatsapp = metaRes.ok ? ((await metaRes.json()) as OrderMeta).storeWhatsapp : null;

  return (
    <div className="label-screen">
      <div className="label-toolbar">
        <AutoPrint />
        <a className="btn" href={`/${area}/orders/${o.id}`}>رجوع للطلب</a>
        <p className="muted">
          في نافذة الطباعة: اختر طابعة الملصقات، حجم الورق 100×100 ملم (4×4 إنش)، الهوامش: بلا، المقياس: 100%.
        </p>
      </div>

      <OrderLabel o={o} whatsapp={storeWhatsapp} />
    </div>
  );
}
