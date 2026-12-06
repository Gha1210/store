import Link from "next/link";

export default function ShopNotFound() {
  return (
    <div className="sh-empty">
      <h1>هذه الصفحة غير موجودة</h1>
      <p>ربما لم تعد القطعة متوفرة، أو الرابط غير صحيح.</p>
      <Link href="/" className="sh-btn">العودة للمتجر</Link>
    </div>
  );
}
