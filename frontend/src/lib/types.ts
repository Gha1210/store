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

/** Which half of the app a screen is in. Employees get the same screens without money they must not see. */
export type Area = "admin" | "staff";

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
  unitSalePrice: number; lineTotal: number; imageUrl: string | null;
  /** Admin only: the staff API leaves it out. */
  unitWholesalePrice?: number;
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
  itemsTotal: number; deliveryFee: number; grandTotal: number;
  /** Admin only: the staff API leaves these out (they feed the profit). */
  deliveryCost?: number | null; itemsCost?: number;
  adCampaignId: number | null; adCampaignName: string | null; notes: string | null; deliveryNotes: string | null;
  createdById: number | null; createdByName: string | null; createdAt: string; updatedAt: string;
  items: OrderItem[]; history: OrderHistory[]; pendingDelete: Approval | null;
};
export type VariantOption = {
  variantId: number; productId: number; productName: string; color: string; size: string; stockQty: number;
  salePrice: number; imageUrl: string | null; productStatus: ProductStatus;
};
export type Option = { id: number; name: string };
export type OrderMeta = { deliveryFee: number; cliqAlias: string | null; storeWhatsapp: string | null; campaigns: Option[]; staff: Option[] };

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
  /** The cash box right now, whatever the range. */
  cashBalance: number;
  profit: {
    sales: number; itemsMargin: number; deliveryFees: number; deliveryCosts: number; adCost: number;
    salaries: number; expenses: number; netProfit: number;
    piecesSold: number; delivered: number; returned: number; refused: number; missingDeliveryCost: number; activeCampaigns: number;
  };
  orders: { created: number; cancelled: number; open: number; settled: number };
  /** Orders created in the range by current status, all seven in the store's order. */
  statuses: { status: OrderStatus; count: number }[];
  pipeline: { pendingPayment: number; preparing: number; shipped: number; pendingDeletes: number };
  topModels: { productId: number; name: string; qty: number; margin: number }[];
  lowStock: { variantId: number; productId: number; productName: string; color: string; size: string; stockQty: number; threshold: number }[];
  lowStockTotal: number;
};

// ---------- Step 6: staff, campaigns, notes, settings ----------
/** weekday follows Date.getDay(): 0 = Sunday ... 6 = Saturday. Times are "HH:mm" or "HH:mm:ss". */
export type Shift = { weekday: number; startTime: string; endTime: string };
export type DecisionStatus = "PENDING" | "APPROVED" | "REJECTED";
export type Leave = {
  id: number; employeeId: number; employeeName: string; fromDate: string; toDate: string; days: number;
  reason: string | null; status: DecisionStatus; decidedByName: string | null; decisionNote: string | null;
  createdAt: string; decidedAt: string | null;
};
export type Employee = {
  id: number; fullName: string; phone: string; status: "ACTIVE" | "BLOCKED"; hiredAt: string | null; notes: string | null;
  /** Monthly, JOD. Admin only. */
  salary: number | null; createdAt: string; schedule: Shift[]; ordersCreated: number; currentLeave: Leave | null;
};
export type Platform = "FACEBOOK" | "INSTAGRAM";
export type BudgetType = "DAILY" | "TOTAL";
/** DAILY: dailyBudget every day it runs (may be open-ended). TOTAL: one budget spread over its days (needs an end). */
export type Campaign = {
  id: number; platform: Platform; name: string; budgetType: BudgetType; dailyBudget: number | null;
  startDate: string; endDate: string | null; days: number | null;
  /** null for an open-ended daily campaign. */
  totalCost: number | null; spentToDate: number;
  messagesCount: number; commentsCount: number; createdAt: string;
  orders: number; delivered: number; deliveredMargin: number; costPerOrder: number | null;
};
export type Audience = "ALL" | "STAFF" | "CUSTOMERS";
export type Note = { id: number; body: string; audience: Audience; showUntil: string | null; active: boolean; authorName: string; createdAt: string };
export type StoreSettings = { deliveryFee: number; cliqAlias: string; storeWhatsapp: string; maxOpenOrders: number };

/** A phone that may not order on the website (admin only). */
export type BlockedPhone = {
  phone: string; reason: string | null; blockedByName: string | null; createdAt: string;
  lastCustomerName: string | null; websiteOrders: number;
};

/** Saturday first, like the store's week. */
export const WEEK: { day: number; label: string }[] = [
  { day: 6, label: "السبت" }, { day: 0, label: "الأحد" }, { day: 1, label: "الاثنين" }, { day: 2, label: "الثلاثاء" },
  { day: 3, label: "الأربعاء" }, { day: 4, label: "الخميس" }, { day: 5, label: "الجمعة" },
];
export const platformLabels: Record<Platform, string> = { FACEBOOK: "فيسبوك", INSTAGRAM: "إنستغرام" };
export const audienceLabels: Record<Audience, string> = { ALL: "الكل", STAFF: "الموظفون", CUSTOMERS: "الزبائن" };
export const decisionLabels: Record<DecisionStatus, string> = { PENDING: "بانتظار القرار", APPROVED: "موافق عليها", REJECTED: "مرفوضة" };
export const decisionTone: Record<DecisionStatus, string> = { PENDING: "pill-amber", APPROVED: "pill-green", REJECTED: "pill-red" };

// ---------- Step 7: employee area ----------
export type StaffNote = { id: number; body: string; authorName: string; createdAt: string };
export type StaffHome = {
  fullName: string; todayWeekday: number; todayShift: Shift | null; schedule: Shift[]; currentLeave: Leave | null;
  notes: StaffNote[]; workload: { pendingPayment: number; preparing: number; shipped: number; myOrdersToday: number };
};

// ---------- Finance: the cash box ----------
export type CashKind = "OPENING" | "DEPOSIT" | "WITHDRAWAL" | "EXPENSE" | "SALARY" | "PURCHASE";
export type CashFlow = {
  opening: number; deposits: number; ordersIn: number; withdrawals: number; purchases: number; ads: number;
  salaries: number; expenses: number; totalIn: number; totalOut: number; net: number;
  settledOrders: number; missingDeliveryCost: number;
};
export type FinanceSummary = {
  from: string; to: string; balance: number; period: CashFlow;
  expensesByCategory: { category: string; amount: number; count: number }[];
};
export type CashEntry = {
  id: number; kind: CashKind; amount: number; date: string; category: string | null; note: string | null;
  employeeId: number | null; employeeName: string | null; salaryMonth: string | null;
  variantId: number | null; productId: number | null; productName: string | null; color: string | null; size: string | null;
  qty: number | null; unitCost: number | null; createdByName: string | null; createdAt: string;
};
/** One line of the statement; amount is signed (+ in, − out). */
export type CashMovement = {
  type: CashKind | "ORDER" | "AD"; date: string; amount: number; title: string; detail: string | null;
  entryId: number | null; orderId: number | null; campaignId: number | null; productId: number | null; employeeId: number | null;
};
export type Payroll = {
  month: string; totalDue: number; totalPaid: number;
  rows: { employeeId: number; fullName: string; status: string; deleted: boolean; salary: number | null; paid: CashEntry | null }[];
};
export const cashKindLabels: Record<CashMovement["type"], string> = {
  OPENING: "رصيد افتتاحي", DEPOSIT: "إيداع", WITHDRAWAL: "سحب", EXPENSE: "مصروف", SALARY: "راتب",
  PURCHASE: "شراء بضاعة", ORDER: "طلب", AD: "إعلان",
};
/** Suggestions only; the admin may type any other kind of expense. */
export const EXPENSE_CATEGORIES = ["إيجار", "تغليف", "مواصلات", "كهرباء وماء", "إنترنت واتصالات", "تصوير", "صيانة", "أخرى"];

/** One row per phone: everyone who ordered plus every website account. */
export type Customer = {
  phone: string; name: string; accountId: number | null; accountStatus: string | null; joinedAt: string | null;
  orders: number; open: number; delivered: number; returned: number; cancelled: number;
  spent: number; lastOrderAt: string | null; blocked: boolean;
};
export type CustomerPage = { items: Customer[]; total: number; page: number; size: number };

export type AdminAccount = { id: number; fullName: string; phone: string; status: string; createdAt: string; me: boolean };

/** /api/admin/reports/products: orders created in the period, cancelled ones left out of "ordered". */
export type ReportVariant = { id: number; color: string; size: string; stock: number; ordered: number; delivered: number; returned: number };
export type ReportProduct = {
  id: number; name: string; category: string; deleted: boolean; stock: number; ordered: number; delivered: number;
  returned: number; revenue: number; profit: number; lastOrderedAt: string | null; variants: ReportVariant[];
};
export type ProductReport = { from: string; to: string; products: ReportProduct[] };

/** Share of settled pieces (delivered or sent back) that came back; null when nothing settled yet. */
export const returnRate = (p: { delivered: number; returned: number }) =>
  p.delivered + p.returned === 0 ? null : p.returned / (p.delivered + p.returned);

/** /api/staff/orders/phone-check: what the team knows about a phone before entering an order. */
export type PhoneCheck = {
  phone: string; orders: number; open: number; delivered: number; returned: number; cancelled: number;
  blocked: boolean; blockReason: string | null; hasAccount: boolean;
  lastName: string | null; lastGovernorate: string | null; lastAddress: string | null; lastOrderNo: string | null; lastAt: string | null;
};
