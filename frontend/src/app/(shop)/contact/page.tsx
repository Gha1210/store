import type { Metadata } from "next";
import Link from "next/link";
import { WhatsAppIcon } from "@/app/print/BrandIcons";
import { whatsapp } from "@/lib/format";
import { getMeta } from "@/lib/shop-server";

export const metadata: Metadata = {
  title: "تواصلي معنا",
  description: "راسلي AYLA Store على واتساب لأي سؤال عن المقاسات أو الطلبات.",
  alternates: { canonical: "/contact" },
};

export default async function ContactPage() {
  const meta = await getMeta();
  return (
    <article className="sh-prose">
      <h1>تواصلي معنا</h1>
      <p>عندك سؤال عن مقاس، لون، أو طلب؟ راسلينا على واتساب ونرد عليك بأقرب وقت.</p>
      {meta.storeWhatsapp ? (
        <p>
          <a className="sh-btn sh-btn-wa" href={whatsapp(meta.storeWhatsapp, "مرحباً AYLA Store")} target="_blank" rel="noreferrer">
            <WhatsAppIcon className="sh-social-icon" />راسلينا على واتساب
          </a>
        </p>
      ) : <p className="sh-muted">رقم التواصل غير متوفر حالياً.</p>}
      {meta.storeWhatsapp && <p className="sh-muted">الرقم: <span dir="ltr">{meta.storeWhatsapp}</span></p>}
      <h2>بخصوص طلب؟</h2>
      <p>اكتبي رقم الطلب في الرسالة، أو تابعي حالته من صفحة <Link href="/track" className="sh-link">تتبع طلبك</Link>.</p>
    </article>
  );
}
