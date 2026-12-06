import type { Metadata } from "next";
import TrackForm from "@/components/shop/TrackForm";

export const metadata: Metadata = {
  title: "تتبع طلبك",
  description: "اعرفي حالة طلبك من AYLA Store برقم الطلب ورقم الهاتف.",
  alternates: { canonical: "/track" },
};

export default function TrackPage() {
  return <TrackForm />;
}
