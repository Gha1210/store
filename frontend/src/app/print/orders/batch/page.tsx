import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { BACKEND_URL, TOKEN_COOKIE } from "@/lib/backend";
import type { OrderDetail, OrderMeta, OrderPage } from "@/lib/types";
import AutoPrint from "../../AutoPrint";
import OrderLabel from "../../OrderLabel";
import "../../label.css";

export const metadata = { title: "ملصقات الطلبات الجديدة" };

/** The backend returns at most 100 orders per page. */
const PAGE = 100;

/** Every order that is still being prepared (not shipped yet), one label per page, oldest first. */
export default async function PrintNewOrders() {
  const session = await getSession();
  if (!session || (session.role !== "ADMIN" && session.role !== "EMPLOYEE")) redirect("/login");
  // Packing is shared work: both roles print. The staff API answers both and never carries costs.
  const area = session.role === "ADMIN" ? "admin" : "staff";
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  const get = async <T,>(path: string): Promise<T> => {
    const res = await fetch(`${BACKEND_URL}/api/staff/${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error("تعذّر تحميل الطلبات");
    return (await res.json()) as T;
  };

  const ids: number[] = [];
  for (let page = 0; ; page++) {
    const p = await get<OrderPage>(`orders?status=PREPARING&page=${page}&size=${PAGE}`);
    ids.push(...p.items.map((s) => s.id));
    if (p.items.length < PAGE || ids.length >= p.total) break;
  }
  const { storeWhatsapp } = await get<OrderMeta>("orders/meta");
  const orders = (await Promise.all(ids.map((id) => get<OrderDetail>(`orders/${id}`))))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return (
    <div className="label-screen">
      <div className="label-toolbar">
        {orders.length > 0 && <AutoPrint />}
        <Link className="btn" href={`/${area}/orders`}>رجوع للطلبات</Link>
        <p className="muted">
          {orders.length === 0
            ? "لا توجد طلبات قيد التجهيز للطباعة."
            : `${orders.length} ملصق — كل الطلبات «قيد التجهيز».`}
        </p>
        {orders.length > 0 && (
          <p className="muted">
            في نافذة الطباعة: اختر طابعة الملصقات، حجم الورق 100×100 ملم (4×4 إنش)، الهوامش: بلا، المقياس: 100%.
          </p>
        )}
      </div>

      {orders.map((o) => <OrderLabel key={o.id} o={o} whatsapp={storeWhatsapp} />)}
    </div>
  );
}
