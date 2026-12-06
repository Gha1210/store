import type { Metadata } from "next";
import CartView from "@/components/shop/CartView";
import { getMeta } from "@/lib/shop-server";

export const metadata: Metadata = { title: "السلة", robots: { index: false } };

export default async function CartPage() {
  const meta = await getMeta();
  return <CartView deliveryFee={meta.deliveryFee} />;
}
