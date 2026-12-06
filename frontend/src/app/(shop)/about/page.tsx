import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "من نحن",
  description: "AYLA Store متجر أزياء نسائية في الأردن: جاكيتات، بلايز، فساتين وتريننغ.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <article className="sh-prose">
      <h1>من نحن</h1>
      <p>AYLA Store متجر أزياء نسائية في الأردن. نختار كل قطعة بعناية: جاكيتات، بلايز، فساتين وتريننغ، لإطلالة مريحة وأنيقة كل يوم.</p>
      <p>نوصّل لكل المحافظات، ومن حقك تعايني طلبك قبل ما تدفعي.</p>
      <p><Link href="/" className="sh-btn">تسوّقي الآن</Link></p>
    </article>
  );
}
