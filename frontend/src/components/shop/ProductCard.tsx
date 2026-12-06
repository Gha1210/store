import Link from "next/link";
import { swatchFor } from "@/lib/colors";
import { jod, type ProductCard as Card } from "@/lib/shop-types";

/** One tile in a product grid: picture (second picture on hover), name, price and the colours it comes in. */
export default function ProductCard({ p, priority = false }: { p: Card; priority?: boolean }) {
  return (
    <Link href={`/p/${p.id}`} className={p.inStock ? "pc" : "pc pc-out"}>
      <span className="pc-media">
        {p.imageUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- images come from our own storage */}
            <img src={p.imageUrl} alt={p.name} loading={priority ? "eager" : "lazy"} />
            {p.hoverImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="pc-hover" src={p.hoverImageUrl} alt="" loading="lazy" aria-hidden="true" />
            )}
          </>
        ) : <span className="pc-noimg" aria-hidden="true">AYLA</span>}
        {!p.inStock && <span className="pc-badge">نفدت الكمية</span>}
      </span>
      <span className="pc-name">{p.name}</span>
      <span className="pc-row">
        <span className="pc-price">{jod(p.salePrice)}</span>
        {p.colors.length > 0 && (
          <span className="pc-colors" aria-label={`الألوان: ${p.colors.join("، ")}`}>
            {p.colors.slice(0, 4).map((c) => (
              <i key={c} title={c} style={{ background: swatchFor(c) ?? undefined }} className={swatchFor(c) ? "" : "unknown"} />
            ))}
            {p.colors.length > 4 && <small>+{p.colors.length - 4}</small>}
          </span>
        )}
      </span>
    </Link>
  );
}
