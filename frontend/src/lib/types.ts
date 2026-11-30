export type Category = { id: number; name: string; slug: string };
export type ProductStatus = "ACTIVE" | "HIDDEN";
export type ProductSummary = {
  id: number; name: string; status: ProductStatus; wholesalePrice: number; salePrice: number;
  categoryId: number; categoryName: string; totalStock: number; variantCount: number; imageUrl: string | null;
};
export type Variant = { id: number; color: string; size: string; sku: string | null; stockQty: number; lowStockThreshold: number };
export type ImageKind = "FRONT" | "BACK" | "EXTRA";
export type ProductImage = { id: number; kind: ImageKind; color: string | null; url: string; sortOrder: number };
export type ProductDetail = {
  id: number; categoryId: number; name: string; description: string | null; status: ProductStatus;
  wholesalePrice: number; salePrice: number; variants: Variant[]; images: ProductImage[];
};
export type InventoryRow = {
  variantId: number; productId: number; productName: string; categoryName: string;
  color: string; size: string; sku: string | null; stockQty: number; lowStockThreshold: number;
};
export type Movement = { id: number; delta: number; reason: string; createdBy: number | null; note: string | null; createdAt: string };

export const reasonLabels: Record<string, string> = {
  ORDER_CREATED: "طلب جديد", ORDER_CANCELLED: "إلغاء طلب", ORDER_DELETED: "حذف طلب", ORDER_EDITED: "تعديل طلب",
  RETURNED: "إرجاع", REFUSED: "رفض عند المعاينة", MANUAL_ADJUST: "تصحيح يدوي", RESTOCK: "إضافة مخزون",
};
export const kindLabels: Record<ImageKind, string> = { FRONT: "أمامية", BACK: "خلفية", EXTRA: "إضافية" };
