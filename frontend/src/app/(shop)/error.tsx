"use client";

/** Shown when the shop cannot reach the backend for a moment. */
export default function ShopError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="sh-empty">
      <h1>تعذّر تحميل الصفحة</h1>
      <p>حدث خلل مؤقت. حاولي مرة أخرى بعد لحظات.</p>
      <button className="sh-btn" onClick={reset}>إعادة المحاولة</button>
    </div>
  );
}
