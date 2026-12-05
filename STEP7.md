# Step 7: employee area (`/staff`)

## What changed for the team
- **One login page for everyone** (`/login`). After logging in, the admin goes to `/admin` and an employee to
  `/staff`. An employee who opens an `/admin` address is sent back to `/staff`, and the admin is sent the other way.
- An employee you add under **الموظفون والدوام** can log in straight away with the phone and password you set.
  Blocking or deleting them stops their access on their next click.
- A blocked employee who types the right password is told their account is blocked and to contact the admin.
  A wrong password still gets the usual "wrong phone or password", so nobody can find out which numbers
  have accounts. Unknown numbers take as long to answer as known ones, for the same reason.

## Run
No database change in this step. Restart the backend (Ctrl+C, then the same export lines as before, see AUTH.md).
The frontend reloads by itself.

## Employee screens
- **الرئيسية** (`/staff`): today's shift (or "يوم عطلة" / leave), notes from the admin (audience "الموظفون" or
  "الكل", until their hide date), how many orders wait for payment, preparation and delivery, how many orders
  the employee entered today, and their recent delete requests with the admin's answer.
- **الطلبات** (`/staff/orders`): the same list, filters, new-order form and order page as the admin's, without
  any cost or margin. Label printing (one order or all "قيد التجهيز") works for employees too.
- **الجرد** (`/staff/inventory`): stock per model, colour and size, low/sold-out filter. Read only.
- **دوامي وإجازاتي** (`/staff/leave`): the weekly schedule the admin set, a leave request form, and their leave
  with its status. A request still waiting can be withdrawn. Requests show up under الموافقات for the admin.
- **حسابي** (`/staff/account`): change their own password. Name/phone changes and forgotten passwords go
  through the admin (employee page → reset password).

## Rules (agreed with the owner, 2026-12-05)
- Employees never receive wholesale prices, items cost, margin or the courier's cost to the store. The backend
  builds a separate answer for them (`StaffOrderDtos`), so the screens cannot show what they never get.
- Employees can make every status move the admin can, including cancel, return and refused at inspection
  (pieces go back to stock). Each move is logged under their name.
- Employees can confirm a payment and upload the CliQ transfer screenshot. Only the admin can undo "مدفوع".
- Employees can write courier/tracking notes. The courier's cost to the store stays with the admin.
- Deleting an order from the employee screen sends a request with a reason; nothing changes until the admin
  approves it. The order page shows the waiting request, and the home screen shows the answer.
- Inventory is view only for employees; restock and corrections stay with the admin.
- Leave requests cannot start in the past, cannot overlap other leave, and are at most 60 days.

## API (under /api/staff; employees and the admin, except where marked)
    GET  orders?q=&status=&paymentStatus=&createdBy=&from=&to=&deletePending=&page=&size=
    GET  orders/meta               GET orders/variant-options?q=
    GET  orders/{id}               POST orders               PUT orders/{id}
    POST orders/{id}/status        {status, note}
    POST orders/{id}/payment       {paymentStatus, proofUrl}   undoing PAID: admin only (403)
    POST orders/{id}/delivery      {deliveryNotes}             courier cost is ignored here
    POST orders/{id}/delete        {reason}                    employee: files a request, answers {deleted:false}
    GET  inventory?lowOnly=&q=
    POST uploads/images            multipart "file", saved under proofs/
    GET  home                      employees only
    GET  leave                     POST leave {fromDate, toDate, reason}     POST leave/{id}/cancel   employees only
    GET  requests                  the employee's own delete requests       employees only

The old test endpoints `/api/admin/ping` and `/api/staff/ping` are removed.

## Tests
13 new backend tests in `staff/StaffAreaIT`, including one that checks every staff answer for wholesale prices
and costs. See TESTING.md.
