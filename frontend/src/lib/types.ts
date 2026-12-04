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

// ---------- Orders ----------
export type OrderStatus = "PENDING_PAYMENT" | "PREPARING" | "SHIPPED" | "DELIVERED" | "CANCELLED" | "RETURNED" | "REFUSED";
export type PaymentMethod = "COD" | "CLIQ";
export type PaymentStatus = "UNPAID" | "AWAITING_TRANSFER" | "PAID";
export type OrderSource = "WEBSITE" | "EMPLOYEE" | "ADMIN";

export type OrderSummary = {
  id: number; orderNo: string; source: OrderSource; status: OrderStatus; paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus; customerName: string; phone: string; governorate: string; itemCount: number;
  grandTotal: number; createdByName: string | null; createdAt: string; deletePending: boolean;
};
export type OrderPage = { items: OrderSummary[]; total: number; page: number; size: number };
export type OrderItem = {
  id: number; variantId: number; productId: number; productName: string; color: string; size: string; qty: number;
  unitSalePrice: number; unitWholesalePrice: number; lineTotal: number; imageUrl: string | null;
};
export type OrderHistory = { fromStatus: OrderStatus | null; toStatus: OrderStatus; changedByName: string | null; note: string | null; changedAt: string };
export type Approval = {
  id: number; type: "DELETE_ORDER"; orderId: number | null; orderNo: string | null; requestedByName: string | null;
  reason: string | null; status: "PENDING" | "APPROVED" | "REJECTED"; decidedByName: string | null;
  decisionNote: string | null; createdAt: string; decidedAt: string | null;
};
export type OrderDetail = {
  id: number; orderNo: string; source: OrderSource; status: OrderStatus; nextStatuses: OrderStatus[]; editable: boolean;
  customerId: number | null; customerName: string; phone: string; governorate: string; address: string;
  deliveryDate: string | null; paymentMethod: PaymentMethod; paymentStatus: PaymentStatus; paymentProofUrl: string | null;
  itemsTotal: number; deliveryFee: number; grandTotal: number; deliveryCost: number | null; itemsCost: number;
  adCampaignId: number | null; adCampaignName: string | null; notes: string | null; deliveryNotes: string | null;
  createdById: number | null; createdByName: string | null; createdAt: string; updatedAt: string;
  items: OrderItem[]; history: OrderHistory[]; pendingDelete: Approval | null;
};
export type VariantOption = {
  variantId: number; productId: number; productName: string; color: string; size: string; stockQty: number;
  salePrice: number; imageUrl: string | null; productStatus: ProductStatus;
};
export type Option = { id: number; name: string };
export type OrderMeta = { deliveryFee: number; cliqAlias: string | null; campaigns: Option[]; staff: Option[] };

export const statusLabels: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "بانتظار الدفع", PREPARING: "قيد التجهيز", SHIPPED: "تم الشحن", DELIVERED: "تم التسليم",
  CANCELLED: "ملغي", RETURNED: "مرتجع", REFUSED: "مرفوض عند المعاينة",
};
// The button that moves an order into a status says what just happened.
export const statusActions: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "بانتظار الدفع", PREPARING: "بدء التجهيز", SHIPPED: "تم الشحن", DELIVERED: "تم التسليم",
  CANCELLED: "إلغاء الطلب", RETURNED: "إرجاع", REFUSED: "رُفض عند المعاينة",
};
export const statusTone: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "pill-amber", PREPARING: "pill-plum", SHIPPED: "pill-blue", DELIVERED: "pill-green",
  CANCELLED: "pill-gray", RETURNED: "pill-red", REFUSED: "pill-red",
};
export const paymentLabels: Record<PaymentStatus, string> = { UNPAID: "غير مدفوع", AWAITING_TRANSFER: "بانتظار التحويل", PAID: "مدفوع" };
export const paymentTone: Record<PaymentStatus, string> = { UNPAID: "pill-gray", AWAITING_TRANSFER: "pill-amber", PAID: "pill-green" };
export const methodLabels: Record<PaymentMethod, string> = { COD: "الدفع عند الاستلام", CLIQ: "تحويل كليك" };
export const sourceLabels: Record<OrderSource, string> = { WEBSITE: "الموقع", EMPLOYEE: "موظف", ADMIN: "المدير" };
export const GOVERNORATES = ["عمّان", "إربد", "الزرقاء", "البلقاء", "مادبا", "جرش", "عجلون", "المفرق", "الكرك", "الطفيلة", "معان", "العقبة"];

// Admin dashboard (GET admin/dashboard?from=&to=). Profit uses the day an order reached its final state.
export type DashboardData = {
  from: string; to: string;
  profit: {
    sales: number; itemsMargin: number; deliveryFees: number; deliveryCosts: number; adCost: number; netProfit: number;
    piecesSold: number; delivered: number; returned: number; refused: number; missingDeliveryCost: number; activeCampaigns: number;
  };
  orders: { created: number; cancelled: number; open: number; settled: number };
  pipeline: { pendingPayment: number; preparing: number; shipped: number; pendingDeletes: number };
  topModels: { productId: number; name: string; qty: number; margin: number }[];
  lowStock: { variantId: number; productId: number; productName: string; color: string; size: string; stockQty: number; threshold: number }[];
  lowStockTotal: number;
};
