/** Storefront lockup for light backgrounds; `light` for the oxblood footer. */
export default function ShopBrand({ light = false }: { light?: boolean }) {
  return (
    <span className="sh-brand">
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static logo */}
      <img src={light ? "/brand/ayla-mark-ivory.png" : "/brand/ayla-mark-black.png"} alt="" width={36} height={33} />
      <span className="sh-brand-name" dir="ltr">AYLA</span>
    </span>
  );
}
