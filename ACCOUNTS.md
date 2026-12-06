# Accounts: admins, forgotten passwords, customers, login limits

Added 2026-12-06, before Step 9. No database migration.

## The first admin
Created automatically when the backend starts and there is no admin yet, from `ADMIN_PHONE`, `ADMIN_PASSWORD`
(10+ characters) and `ADMIN_NAME` (local `.env`, or Render's environment). Once an admin exists these values
do nothing (except with `ADMIN_RESET`, below).

## More admins
Settings → «حسابات المدراء»: add an admin, give another admin a new password, or delete another admin.
Every change asks for your own password again. You cannot delete yourself, so one admin always stays.
API: `GET/POST /api/admin/admins`, `POST /api/admin/admins/{id}/password`, `POST /api/admin/admins/{id}/delete`.

## Forgotten passwords
- Employee: the admin sets a new one on the employee's page (as before).
- Customer: she asks on WhatsApp; the admin opens «الزبائن», presses «كلمة سر جديدة», and sends it to her.
  API: `POST /api/admin/customers/{id}/password`.
- An admin: another admin sets a new one in Settings.
- Every admin locked out (emergency): set `ADMIN_RESET=true` with `ADMIN_PHONE` = that admin's phone and
  `ADMIN_PASSWORD` = the new password, restart the backend once, log in, then **delete `ADMIN_RESET`**
  (otherwise every restart sets the password back). It also un-blocks that admin and is written to audit_logs.
  It never creates an admin and never touches an employee or customer.

## Customers page (`/admin/customers`)
One row per phone number: everyone who ordered (website or entered by staff) plus every website account.
Shows orders, open, delivered, returned/refused, cancelled, total paid (delivered orders), last order,
account and blocked state. Search by name or phone; filters: open order, returns, has account, blocked.
The order count links to `/admin/orders?q=<phone>`. Block / unblock uses the existing blocked-phones API.
Admin only.

## Login limit
After 8 wrong passwords for one phone within 15 minutes, that phone gets 429 "try again after N minutes",
even with the right password, until the 15 minutes are up. Counted per phone (everyone reaches the backend
through the Next.js server, so per-IP would lock everybody together). Unknown phones are counted the same,
so the answer never reveals whether a number has an account. A correct login, or a password set by an admin,
clears the count. Kept in memory: a backend restart clears it (fine with one Render instance).

Known limit: someone who knows a phone number can keep that account locked by guessing wrong over and over.
A password reset by another admin unlocks it at once.

## Tests
`LoginThrottleIT`, `AdminAccountIT` (includes the `ADMIN_RESET` cases), `CustomerAdminIT`. 144 backend tests pass.
