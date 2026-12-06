# Step 8: customer storefront

Status: **done**: backend, admin additions and the storefront.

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

## Storefront (what customers see)
The shop is now the home page (`/`). The team still signs in at `/login`, which also refuses customer accounts,
and `/admin` and `/staff` work as before.

| Address | Page |
|---|---|
| `/` | Home: banner, the four categories (each shows the picture of its newest piece), new arrivals, and the store's promises (delivery, inspect before paying, cash on delivery) |
| `/c/<slug>` | One category, with sort (newest, price up, price down) and page links |
| `/search?q=` | Search, and also "all pieces" when empty |
| `/p/<id>` | Product: photos (those for the chosen colour first), colour and size buttons (sold-out ones greyed out), quantity, "add to bag", "only N left", a WhatsApp question link, and similar pieces |
| `/cart` | The bag. It is saved on the customer's phone, so it survives closing the browser. When opened, it re-checks prices and stock and says what changed |
| `/checkout` | Name, phone, governorate, address, notes; cash on delivery or CliQ (CliQ is shown only when a CliQ alias is set). It remembers a guest's address on that device |
| `/order/<no>` | The confirmation after checkout: order number, CliQ alias with a copy button and a "send the transfer photo" WhatsApp button, progress, pieces and totals |
| `/track` | Tracking by order number + phone |
| `/account` | Sign in / open an account; when signed in: my orders, change name, change password, sign out |
| `/delivery`, `/contact`, `/about` | Short pages that use only rules you agreed (no promised delivery times) |

- **Search engines:** each category and product page has its own title, description and canonical link. Product
  pages also carry structured data (price, stock). `/sitemap.xml` lists all pages and products, and `/robots.txt`
  keeps the admin, staff, cart, checkout and account pages out of search results.
- **Customer sign-in** uses its own cookie (`shop_token`), so the team's admin session and a test customer
  account in the same browser never mix. The browser reaches the backend only through `/api/shop/...`, which
  allows only the public and customer areas.
- **Set before launch:** `SITE_URL` (the real address, for example `https://aylastore.jo`) in the frontend's
  environment, so links in the sitemap and in shared posts point to the right place. Check the delivery fee and
  CliQ alias in الإعدادات.
- **Wording:** the shop talks to customers in the feminine form, like your posts. Customer-facing statuses are
  "بانتظار التحويل", "قيد التجهيز", "مع المندوب", "تم التسليم", "ملغي" and "مُرجع".

## Still to do (Step 9)
- Rate limits on checkout, register and login.
- An Instagram link in the footer, once you give the account address.
- Use `next/image` for product photos when hosting is chosen (lint warns about plain `<img>`; harmless now).

## QA pass before Step 9 (2026-12-06)
Checked on a throwaway copy of the database. Backend 127 tests, frontend 26 unit tests, a production build, 67
API checks (bad inputs, odd ids, website orders in the admin and staff flows, limits, blocking, tracking,
accounts), and a browser pass over the shop at phone and desktop width plus the admin and staff screens.

Bugs found and fixed:
- **Editing a website order moved it between accounts.** When the admin or an employee saved a website order,
  the backend re-linked it to whoever had registered the phone on it. A gift a signed-in customer sent to another
  number vanished from her "my orders", and a guest's order placed with a registered customer's number showed up
  in that customer's account. Website orders now keep the account they were placed from.
- **An empty entry in an order's piece list crashed the request** (server error instead of a message), on the
  website, admin and staff order forms. It is now refused with a clear message. Any other unexpected server error
  now answers in Arabic and is logged in full.
- **The phone menu (☰) opened as a tiny broken box** in the header corner. It now slides in over the page.
- A blocked customer signing in on the shop saw the employees' message ("contact the admin"). Customers now get
  their own wording.
- A link to a page past the last page of a category showed an empty grid with the full piece count. It now says
  the page is empty and links back to the first page.
- Small improvement: a governorate typed without the shadda ("عمان") is accepted and saved as "عمّان".

Known and left as is: the "+" in the bag can go above what is left in stock. Checkout then refuses with
"المتوفر N فقط", so nothing wrong can be ordered.
