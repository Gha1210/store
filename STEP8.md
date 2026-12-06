# Step 8: customer storefront

Status: **backend and admin additions done**. The storefront pages come next.

## Rules (agreed with the owner, 2026-12-06)
- **Guest checkout.** Customers order with name, phone, governorate and address. An account (phone + password)
  is optional and only adds "my orders".
- **"My orders" lists only website orders placed while signed in.** There is no SMS check on the phone, so anyone
  could open an account with someone else's number. That is why orders are never attached to an account by phone
  alone: not guest orders, and not orders the staff entered.
- **Open-order limit.** One phone may have at most `max_open_orders` website orders open at once (waiting for
  payment, being prepared or shipped). It starts at 2, and 0 means no limit. Orders entered by staff are not
  counted and not limited.
- **Blocked phones.** The admin can block a phone number. It can no longer order on the website or open an
  account, and a customer account with that number is blocked too. Staff can still enter an order for the number
  by hand (for example after a phone call).
- Website orders skip phone confirmation, like before: cash on delivery orders start as "قيد التجهيز", and CliQ
  orders start as "بانتظار الدفع" with the CliQ alias shown to the customer.
- The delivery fee always comes from settings, so customers cannot change it.
- Only products that are **ظاهر** and in an active category can be seen or bought. Customers never see wholesale
  prices, the courier's cost, staff names, internal notes or the real stock count. They see at most 10 available,
  plus a "only a few left" flag at the variant's low-stock threshold.
- If a price changed between the cart and checkout, the order is refused and the customer is asked to check the
  cart again.

## Run
New migration **V6** (`max_open_orders` setting, `blocked_phones` table, two indexes). Flyway applies it on the
next backend start.

## API
Public, no login needed (`/api/public`):

    GET  meta                       delivery fee, CliQ alias, store WhatsApp, governorates, categories
    GET  categories
    GET  products?category=<slug>&q=&sort=new|price_asc|price_desc&page=&size=   (max 48 per page)
    GET  products/{id}              images, variants with available (max 10) and lowStock
    POST orders                     {customerName, phone, governorate, address, paymentMethod, notes,
                                     items:[{variantId, qty}], expectedItemsTotal}
                                    403 = blocked phone, 409 = limit reached / price changed / not enough stock
    POST orders/track               {orderNo, phone}. POST so the phone never shows up in a URL
    POST register                   {fullName, phone, password}, answers like /api/auth/login

The search ignores hamza and ة/ه and ى/ي differences, and also matches description, category name and colour.
Sold-out products are always listed last. A signed-in customer's token is read on `POST orders`, so the order
goes under "my orders".

Customers sign in with the usual `POST /api/auth/login` (role `CUSTOMER`). Signed-in customers (`/api/customer`):

    GET  me      PUT me {fullName}
    GET  orders  GET orders/{orderNo}

Changing the password uses the existing `POST /api/auth/password`.

Admin:

    GET    /api/admin/blocked-phones
    POST   /api/admin/blocked-phones {phone, reason}     a staff phone is refused
    DELETE /api/admin/blocked-phones/{phone}
    PUT    /api/admin/settings  now takes maxOpenOrders (0–50; leave it out to keep the current value)

## Code
- `com.store.shop`: `ShopService`, `ShopController`, `CustomerController`, `BlockedPhoneAdminController`,
  `ShopDtos`. These answers are built separately from the admin ones, so they cannot carry costs.
- `OrderService.create` and the new `OrderService.createFromWebsite` share one `insert` method. Stock, order number,
  item snapshots and history all work exactly as for staff orders. A website order has `source = WEBSITE`, no
  `created_by`, and the history note "طلب من الموقع".

## Tests
12 new tests in `shop/ShopIT` (124 in total, all pass).

## Admin screens
- **الإعدادات** has a new field, "حد الطلبات المفتوحة لكل رقم (الموقع)": 0 to 50, and 0 means no limit.
- **الإعدادات** also has a new card, "الأرقام المحظورة من الطلب عبر الموقع". Type a phone in any format plus an
  optional reason, then press "حظر الرقم". The list shows the number, the latest customer name used with it, how
  many website orders it placed, and when and by whom it was blocked. "إلغاء الحظر" asks before it removes the
  block.
- On a **website order's page** the admin has a "حظر الرقم" button. It asks for a reason and blocks the order's
  phone. The order itself does not change; cancel it separately if it was fake. Employees don't see this button.

## Testing on a throwaway copy
`.claude/launch.json` has two extra entries, `backend-qa` (port 8081, database `store_qa`) and `frontend-qa`
(port 3001). Copy the database first, for example:

    docker exec store-db psql -U store -d postgres -c "CREATE DATABASE store_qa"
    docker exec store-db sh -c "pg_dump -U store store | psql -q -U store store_qa"

Drop it afterwards with `DROP DATABASE store_qa WITH (FORCE)`.

## Still to do in Step 8
- Storefront pages (Arabic, right to left, built for phones, pages built on the server for SEO).
- The staff `/login` page sends every role that isn't EMPLOYEE to `/admin`. A customer signing in there gets
  403 on every call, so there is no leak, but they should be sent to the shop instead.
- Step 9: rate limits on checkout, register and login.
