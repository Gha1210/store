/** AYLA Store lockup for dark (oxblood) backgrounds: ivory BG monogram + serif wordmark. */
export default function Brand({ sub = "لوحة الإدارة", size = 38 }: { sub?: string; size?: number }) {
  return (
    <span className="brand-lockup">
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static logo, no optimisation needed */}
      <img className="brand-mark" src="/brand/ayla-mark-ivory.png" alt="" width={size} height={size} />
      <span>
        <span className="brand-name" dir="ltr">AYLA <small>Store</small></span>
        {sub && <span className="brand-sub">{sub}</span>}
      </span>
    </span>
  );
}
