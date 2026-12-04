# Step 4: orders

## Database
One new migration, `V3__order_numbers.sql`. It adds a small table for the daily order counter, plus three indexes.
Flyway runs it by itself the next time the backend starts. This works on local Docker and on Supabase, because
Supabase was baselined at version 2.

## Run
1. Backend tab: stop it (Ctrl+C), then start it again with the same export lines as before (AUTH.md).
   Look for `Successfully applied 1 migration ... now at version v3`. Locally you will see "already at v3",
   because the migration was applied during testing.
2. Frontend tab: `npm run dev` (it reloads by itself).

## Rules built in (agreed with the owner)
- Order number: `A-YYMMDD-NNN`, using the Amman date and a counter that restarts each day (e.g. `A-261204-007`).
- Stock is taken when the order is saved. Each variant row is locked first, so two people can't sell the same
  last piece. If anything is short, the whole order is refused and every short piece is named.
- Cash (COD) orders start at "قيد التجهيز", unpaid. CliQ orders start at "بانتظار الدفع", waiting for the transfer.
  Confirming the transfer moves a CliQ order to "قيد التجهيز" on its own.
- Status moves: PENDING_PAYMENT → PREPARING/CANCELLED; PREPARING → SHIPPED/CANCELLED;
  SHIPPED → DELIVERED/RETURNED/REFUSED; DELIVERED → RETURNED. Cancelled, returned and refused orders put their
  pieces back in stock, each with its own reason in the stock log.
- Items, customer details and payment method can only be edited before the order ships. Edits move only the
  difference in stock. Pieces already on the order keep their original price; pieces added later take today's price.
- Prices are copied onto the order (sale and wholesale), and so is the delivery fee (`app_settings.delivery_fee`).
- Delete is soft. An admin deletes straight away: pieces that haven't already come back return to stock, and the
  delete is written to `audit_logs`. An employee delete creates a DELETE_ORDER approval request instead.
  The backend logic is ready; the employee screens come in Step 7.
- Delivery notes and the courier's cost to the store can be changed at any status.

## Try it (in the browser, logged in as admin)
1. "الطلبات" → "+ طلب جديد": fill in the customer, search for pieces and add them, choose COD, then save.
   Check "الجرد": the stock went down.
2. On the order page: "تعديل الطلب" → change a quantity → save. Then press "تم الشحن": the edit button is
   replaced by "مقفل بعد الشحن".
3. Press "رُفض عند المعاينة": the pieces return to stock. The variant's "السجل" on the product page shows it.
4. Make a CliQ order: it starts as "بانتظار الدفع". Upload a transfer screenshot, then press "تأكيد وصول التحويل".
5. Orders list: search by number, name or phone, then filter by status, payment, dates, or pending deletes.

## API (all under /api/admin, admin only)
    GET  orders?q=&status=&paymentStatus=&source=&createdBy=&from=&to=&deletePending=&page=&size=
    GET  orders/meta                     delivery fee, CliQ alias, campaigns, staff
    GET  orders/variant-options?q=       pieces for the order form
    GET  orders/{id}
    POST orders                          create
    PUT  orders/{id}                     edit (only before shipping)
    POST orders/{id}/status              {status, note}
    POST orders/{id}/payment             {paymentStatus, proofUrl}
    POST orders/{id}/delivery            {deliveryNotes, deliveryCost}
    POST orders/{id}/delete              {reason}
    GET  approvals?status=PENDING
    POST approvals/{id}/decision         {approve, note}

## Shipping label (print)
"طباعة الملصق" on the order page opens `/print/orders/{id}` in a new tab and brings up the print dialog.
It's a 10×10 cm (100×100 mm) label in black only, for the thermal label printer. It shows the logo and an
Instagram QR code, the order number, the recipient (name, phone, governorate, address), a boxed amount to collect
(or "paid, collect nothing"), what to collect if the order is refused, the pieces inside with each piece's sale
price (so the courier can handle a partial return), the order notes, and the store's WhatsApp number for questions
and feedback. It shows no wholesale prices. Orders with more than 4 lines get a tighter contents list.
In the print dialog: choose the label printer, paper 100×100 mm (4×4"), margins none, scale 100%.
