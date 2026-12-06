import type { Metadata } from "next";
import CheckoutForm from "@/components/shop/CheckoutForm";
import { getCustomer, getMeta } from "@/lib/shop-server";

export const metadata: Metadata = { title: "إتمام الطلب", robots: { index: false } };

export default async function CheckoutPage() {
  const [meta, customer] = await Promise.all([getMeta(), getCustomer()]);
  return <CheckoutForm meta={meta} customer={customer} />;
}
