"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, json } from "@/lib/api";
import type { Area, OrderDetail, OrderMeta } from "@/lib/types";
import OrderForm from "@/components/OrderForm";
import Icon from "@/components/Icon";

export default function NewOrder({ area }: { area: Area }) {
  const router = useRouter();
  const [meta, setMeta] = useState<OrderMeta | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<OrderMeta>(`${area}/orders/meta`).then(setMeta).catch((e) => setError((e as Error).message));
  }, [area]);

  return (
    <>
      <div>
        <Link href={`/${area}/orders`} className="back"><Icon name="back" size={16} />الطلبات</Link>
        <div className="page-head"><h1>طلب جديد</h1></div>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {!meta ? (!error && <div className="loading">جارٍ التحميل...</div>) : (
        <OrderForm
          area={area}
          deliveryFee={meta.deliveryFee}
          campaigns={meta.campaigns}
          submitLabel="حفظ الطلب"
          onSubmit={async (body) => {
            const o = await api<OrderDetail>(`${area}/orders`, { method: "POST", ...json(body) });
            router.push(`/${area}/orders/${o.id}`);
          }}
        />
      )}
    </>
  );
}
