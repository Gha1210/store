import Link from "next/link";

// Shown for unknown addresses and for missing records (e.g. the label of a deleted order).
export default function NotFound() {
  return (
    <main className="not-found">
      <h1>الصفحة غير موجودة</h1>
      <p className="muted">ربما حُذف هذا الطلب أو الموديل، أو الرابط غير صحيح.</p>
      <p><Link href="/" className="btn">العودة إلى الصفحة الرئيسية</Link></p>
    </main>
  );
}
