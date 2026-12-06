import type { Metadata } from "next";
import Link from "next/link";
import { getMeta } from "@/lib/shop-server";
import { jod } from "@/lib/shop-types";

export const metadata: Metadata = {
  title: "التوصيل والإرجاع",
  description: "التوصيل لكل محافظات الأردن، المعاينة عند الاستلام، والدفع عند الاستلام أو بتحويل كليك.",
  alternates: { canonical: "/delivery" },
};

// Only rules the owner agreed (see business decisions). Delivery times are not promised.
export default async function DeliveryPage() {
  const meta = await getMeta();
  return (
    <article className="sh-prose">
      <h1>التوصيل والإرجاع</h1>

      <h2>التوصيل</h2>
      <ul>
        <li>نوصّل لكل محافظات الأردن: {meta.governorates.join("، ")}.</li>
        <li>رسوم التوصيل ثابتة{meta.deliveryFee > 0 ? `: ${jod(meta.deliveryFee)} على الطلب كاملاً` : ""}، وتظهر في السلة قبل تأكيد الطلب.</li>
        <li>بعد الطلب نجهّز القطع ونسلّمها للمندوب، وهو يتصل فيك قبل الوصول.</li>
      </ul>

      <h2>الدفع</h2>
      <ul>
        <li><b>عند الاستلام:</b> تدفعي للمندوب بعد ما تعايني القطع.</li>
        {meta.cliqAlias && <li><b>تحويل كليك:</b> بعد الطلب نعطيك اسم كليك، ونبدأ التجهيز بعد وصول التحويل.</li>}
      </ul>

      <h2>المعاينة والإرجاع</h2>
      <ul>
        <li>من حقك تعايني القطع عند الاستلام قبل الدفع.</li>
        <li>إذا ما ناسبتك، رجّعيها للمندوب مباشرة وادفعي رسوم التوصيل فقط.</li>
      </ul>

      <h2>تعديل أو إلغاء الطلب</h2>
      <p>راسلينا على واتساب مع رقم الطلب قبل ما يُشحن، ونعدّله أو نلغيه لك. <Link href="/contact" className="sh-link">تواصلي معنا</Link></p>
    </article>
  );
}
