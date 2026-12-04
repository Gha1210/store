# Step 6: employees, ads, approvals, notes, settings

## Database
One new migration, `V4__staff_ads_settings.sql`. It adds the `store_whatsapp` setting (filled with the number that
used to be written into the shipping label code) and a few indexes. The tables themselves exist since V1.
Flyway applies it the next time the backend starts: look for `now at version v4`.

## Run
1. Backend tab: stop it (Ctrl+C), then start it again with the same export lines as before (AUTH.md).
2. Frontend tab: `npm run dev` reloads by itself.

## Screens
- **الموظفون والدوام** (`/admin/employees`): list with today's shift, working days, upcoming leave, orders entered.
  "+ موظف جديد" creates an EMPLOYEE account (phone + password of 8+ characters). Each employee has a page to edit
  details, reset the password, block/unblock, delete, set the weekly schedule and record leave.
- **الإعلانات** (`/admin/ads`): Facebook/Instagram campaigns with dates, cost, messages and comments. Each row shows
  how many orders chose that campaign, the cost per order, and the profit of its delivered orders.
- **الموافقات** (`/admin/approvals`): employees' requests to delete an order, and leave requests. Approve or
  reject with an optional note; "عرض القرارات السابقة" shows past decisions.
- **الملاحظات العامة** (`/admin/notes`): short messages for the staff, customers, or both, optionally hidden after
  a chosen day. Staff see theirs in Step 7, customers in Step 8.
- **الإعدادات** (`/admin/settings`): delivery fee, CliQ alias, store WhatsApp number (printed on labels), and
  changing your own password.

## Rules (agreed with the owner, 2026-12-05)
- "Hours" means a weekly schedule: shift times per weekday. No clock-in/out.
- The screen creates employee accounts only. Another admin is still added by hand.
- Blocking an employee or deleting them stops their access on their next click, not when their login expires.
- Deleting an employee is soft: their orders still show who entered them, their pending leave is rejected, and
  their phone number becomes free for a new account.
- Leave: no overlapping leave for the same person, at most 60 days at once, end date not before start date.
  Leave the admin records is approved straight away. Employees will request leave in Step 7 (not in the past).
- A campaign that orders point to cannot be deleted (it would lose the attribution); change its cost or end date
  instead. A campaign without an end date counts as running until today on the dashboard.
- A new delivery fee applies to orders created after the change; existing orders keep theirs.
- Every change on these screens is written to `audit_logs`.

## API (all under /api/admin, admin only, except the last one)
    GET  employees                 GET employees/{id}
    POST employees                 PUT employees/{id}
    POST employees/{id}/status     {status: ACTIVE | BLOCKED}
    POST employees/{id}/password   {password}
    POST employees/{id}/delete
    PUT  employees/{id}/schedule   {shifts: [{weekday 0=Sunday..6=Saturday, startTime, endTime}]}
    POST employees/{id}/leave      {fromDate, toDate, reason}
    GET  leave?status=&employeeId=
    POST leave/{id}/decision       {approve, note}
    POST leave/{id}/delete
    GET  campaigns                 GET campaigns/{id}
    POST campaigns                 PUT campaigns/{id}       POST campaigns/{id}/delete
    GET  notes                     POST notes               PUT notes/{id}            POST notes/{id}/delete
    GET  settings                  PUT settings
    POST /api/auth/password        {currentPassword, newPassword}   any logged-in user

## Tests
27 new backend tests (StaffIT, CampaignIT, NoteIT, SettingsIT); 91 in total. See TESTING.md.
