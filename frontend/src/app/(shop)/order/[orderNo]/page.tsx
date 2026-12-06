import type { Metadata } from "next";
import TrackForm from "@/components/shop/TrackForm";

export const metadata: Metadata = { title: "طلبك", robots: { index: false } };

/** Where checkout lands. Opened later or on another device, it asks for the phone like the tracking page. */
export default async function OrderPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const { orderNo } = await params;
  return <TrackForm initialNo={decodeURIComponent(orderNo).slice(0, 20)} fromCheckout />;
}
