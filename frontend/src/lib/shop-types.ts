// What the storefront receives from /api/public and /api/customer. No costs or staff data ever arrive here.
import type { OrderStatus, PaymentMethod, PaymentStatus } from "./types";

export type ShopCategory = { id: number; name: string; slug: string };

export type ShopMeta = {
  deliveryFee: number; cliqAlias: string | null; storeWhatsapp: string | null;
  governorates: string[]; categories: ShopCategory[];
};

export type ProductCard = {
  id: number; name: string; salePrice: number; categorySlug: string; categoryName: string;
  imageUrl: string | null; hoverImageUrl: string | null; colors: string[]; inStock: boolean;
};

export type ProductPage = { items: ProductCard[]; total: number; page: number; size: number };

export type ShopVariant = { id: number; color: string; size: string; available: number; lowStock: boolean };
export type ShopImage = { kind: "FRONT" | "BACK" | "EXTRA"; color: string | null; url: string };

export type ProductView = {
  id: number; name: string; description: string | null; salePrice: number; category: ShopCategory;
  images: ShopImage[]; variants: ShopVariant[]; inStock: boolean;
};

export type ShopOrderItem = {
  productId: number; productName: string; color: string; size: string; qty: number;
  unitPrice: number; lineTotal: number; imageUrl: string | null;
};

export type ShopOrder = {
  orderNo: string; status: OrderStatus; paymentMethod: PaymentMethod; paymentStatus: PaymentStatus;
  customerName: string; phone: string; governorate: string; address: string; notes: string | null;
  items: ShopOrderItem[]; itemsTotal: number; deliveryFee: number; grandTotal: number; createdAt: string;
  steps: { status: OrderStatus; at: string }[]; cliqAlias: string | null; storeWhatsapp: string | null;
};

export type ShopOrderSummary = {
  orderNo: string; status: OrderStatus; paymentMethod: PaymentMethod; paymentStatus: PaymentStatus;
  itemCount: number; grandTotal: number; createdAt: string; imageUrl: string | null;
};

export type Customer = { fullName: string; phone: string };

/** Customer-facing wording for each order state. */
export const shopStatus: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "بانتظار التحويل", PREPARING: "قيد التجهيز", SHIPPED: "مع المندوب", DELIVERED: "تم التسليم",
  CANCELLED: "ملغي", RETURNED: "مُرجع", REFUSED: "مُرجع عند الاستلام",
};

export const SORTS: { value: string; label: string }[] = [
  { value: "new", label: "الأحدث" },
  { value: "price_asc", label: "السعر: من الأقل" },
  { value: "price_desc", label: "السعر: من الأعلى" },
];

/** JOD with 2 decimals, the way the shop shows prices. */
export const jod = (n: number) => `${n.toFixed(2)} د.أ`;

/** "قطعة واحدة", "قطعتان", "3 قطع", "11 قطعة": Arabic counting for pieces. */
export function pieces(n: number): string {
  if (n === 1) return "قطعة واحدة";
  if (n === 2) return "قطعتان";
  if (n >= 3 && n <= 10) return `${n} قطع`;
  return `${n} قطعة`;
}
