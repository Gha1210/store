import { swatchFor } from "@/lib/colors";

export function ColorName({ name }: { name: string | null | undefined }) {
  if (!name) return null;
  const hex = swatchFor(name);
  return (
    <span className="color">
      <span className={hex ? "swatch" : "swatch swatch-unknown"} style={hex ? { background: hex } : undefined} />
      {name}
    </span>
  );
}

export function SizeTag({ size }: { size: string }) {
  return <span className="size-tag">{size}</span>;
}

export function Stock({ qty, low }: { qty: number; low?: number }) {
  if (qty <= 0) return <span className="stock stock-out">نفد</span>;
  const isLow = low !== undefined && qty <= low;
  return (
    <span className={isLow ? "stock stock-low" : "stock"}>
      {qty}
      {isLow && <small>منخفض</small>}
    </span>
  );
}

export function Price({ value }: { value: number }) {
  return <span className="price">{value.toFixed(2)}<small>د.أ</small></span>;
}
