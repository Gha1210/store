# Admin and team tools (added 2026-12-06, before Step 9)

No database migration. Backend: 157 tests pass. Frontend: 36 unit tests pass, production build OK.

## 1. Activity log (`/admin/activity`, «سجل العمليات»)

Added 2026-12-06. Admin only, read-only. No database migration.

One feed, newest first, grouped by day, built from what the store already records:
- `audit_logs`: employees, admins, leave, money, campaigns, blocked phones, customer passwords, settings, notes,
  and now products (see below);
- `order_status_history`: order created (`ORDER_CREATED`) and every status move (`ORDER_STATUS`);
- `stock_movements` with reason RESTOCK or MANUAL_ADJUST (order-driven stock moves are left out: the order
  entries already say it);
- `approval_requests`: an employee asking to delete an order (`DELETE_REQUESTED`).

Filters: type (orders, products & stock, money & ads, team, customers, settings & notes), who (any admin or
employee, deleted ones included, or "the website and system" = no team member), date range, and text search
in the order number / product / person name and the details.

New audit entries in `CatalogService`: `PRODUCT_CREATED`, `PRODUCT_UPDATED` (only the name, prices and status
that changed, before → after), `PRODUCT_DELETED`, `VARIANT_ADDED` (a colour/size added later).

API: `GET /api/admin/activity?group=&actor=&from=&to=&q=&page=&size=`, `GET /api/admin/activity/actors`.
Arabic sentences are built in `frontend/src/lib/activity.ts` (tested in `activity.test.ts`).
Not logged: logins, image changes, variant label edits.
Tests: `ActivityIT` (148 backend tests pass).

## 2. Products report (`/admin/reports/products`, «أداء الموديلات»)
Per product, and per colour/size when expanded: pieces ordered (cancelled left out), delivered, returned or
refused, return rate (returned ÷ (delivered + returned)), profit on delivered pieces, stock now, last order.
Counts orders **created** in the period (default last 30 days, at most a year). Sort: most ordered, most
profitable, highest returns, or "idle" (stock on the shelf and not ordered in the period; oldest last order
first). Deleted products appear only if they sold in the period. Admin only (shows profit).
API: `GET /api/admin/reports/products?from=&to=`. Tests: `ProductReportIT`.

## 3. New website orders badge
A red number on «الطلبات» (admin and employees), and "(n)" in the tab title, counting website orders that
are still waiting (payment or preparing) and that nobody on the team has touched: no status change, edit or
payment change by an admin or employee. Opening an order does not clear it; acting on it does. Checked every
minute and when the tab comes back into view; a short chime plays when the number goes up (browsers may block
sound until the page was clicked once). The link then opens the orders list filtered to those orders
(checkbox «جديدة من الموقع لم يتعامل معها أحد»).
API: `GET /api/staff/orders/new-website`, `?newWebsite=true` on both order lists. Tests: `NewWebsiteOrdersIT`.

## 4. Phone check in the new-order form (admin and employees)
After the phone is typed: number of past orders, delivered, returned/refused, cancelled, open now, blocked
(with reason), has a website account, and the last order's name and address with a button to copy them into
the form. Not shown when editing an order. No money in it (employees see it too).
API: `POST /api/staff/orders/phone-check` (POST keeps the phone out of URLs and logs). Tests: `PhoneCheckIT`.

## 5. WhatsApp messages on the order page
The «واتساب» link next to the phone is now a menu of ready messages that fit the order's state: confirm the
order (pieces, total, address), ask for the CliQ transfer (with the store's alias), shipped (with the cash to
pay if unpaid), thanks after delivery, and a general one. They open in WhatsApp so the text can still be
changed before sending. The wording lives in `frontend/src/lib/waTemplates.ts` (tested); it is not editable
from the admin yet.

## 6. Excel export (CSV)
- Orders page «تصدير Excel»: orders (one per row, with costs) or order lines (one piece line per row, with
  margin). Uses the page's date range and status filter; with no range it takes this month.
- Finance page «تصدير Excel»: the cash-box statement for the chosen period.
Files are UTF-8 CSV with a BOM so Excel shows Arabic; phones keep their leading 0; cells that would start a
formula get an apostrophe. Admin only. At most a year per file.
API: `GET /api/admin/export/orders|order-items|cash?from=&to=&status=`. Tests: `ExportIT`.
The proxy (`app/api/proxy`) now passes bytes and the Content-Disposition header through unchanged.
