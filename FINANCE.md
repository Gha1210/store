# Finance: cash box, salaries, ad budgets (before Step 8)

## Database
One new migration, `V5__finance.sql`: `cash_entries` table, `employee_profiles.salary`, and
`ad_campaigns.budget_type` / `daily_budget`. Flyway applies it on the next backend start (`now at version v5`).
Restart the backend after pulling, otherwise the new frontend pages get errors from the old backend.

## Screens
- **لوحة التحكم**: the cash box balance right now (whatever the period), an "حالة الطلبات" chart (orders created
  in the period by current status), and salaries + other expenses in the profit calculation. New "هذا الشهر" period.
- **المالية › الصندوق** (`/admin/finance`): balance, money in and out over a period, and a statement of every
  movement. Buttons for opening balance (once), deposit and withdrawal.
- **المالية › المصاريف**: rent, packaging, transport... by type, with add/edit/delete.
- **المالية › الرواتب**: one row per employee for a month; "صرف الراتب" (amount pre-filled from the salary,
  can be changed), and undo.
- **المالية › مشتريات البضاعة**: every stock purchase (qty x wholesale price). Deleting one returns the money to
  the box but leaves the stock.
- **الموظفون**: monthly salary when adding or editing an employee; shown in the list and on the profile, which also
  lists the salaries paid.
- **الإعلانات**: budget type like Meta: daily budget (may stay open) or whole-campaign budget (needs an end date).
  The list shows the budget and what has been spent up to today.
- Adding stock (new model, new colour/size, or "إضافة مخزون") has a "خصم من الصندوق" tick, on by default. Untick it
  for stock that was already in the shop before the system, or not paid from the box.

## Rules (agreed with the owner, 2026-12-05)
- Balance = opening + deposits + order cash − purchases − ads − salaries − expenses − withdrawals.
- Order cash counts on the day the order reached its final state: DELIVERED = grand total − courier cost;
  RETURNED / REFUSED = delivery fee − courier cost. Cancelled and open orders add nothing.
- Purchases are written automatically on RESTOCK at the product's wholesale price at that moment. Manual
  corrections (MANUAL_ADJUST) don't touch the box.
- Ads leave the box day by day up to today: the daily budget, or the whole budget spread over the campaign's days.
- Salaries leave the box when "صرف" is pressed: one payment per employee per month.
- Net profit on the dashboard now also subtracts salaries and expenses paid in the period. Purchases are not
  subtracted again (the wholesale price is already in the margin).
- No dates in the future. Every change is written to `audit_logs`. Employees can't reach any of this (`/api/admin`).

## API (all under /api/admin/finance, admin only)
    GET  summary?from=&to=          balance now + flow for the period (missing from = start of to's month)
    GET  movements?from=&to=        statement lines (entries, settled orders, campaign spend)
    GET  entries?kind=&employeeId=&from=&to=
    POST entries                    {kind: OPENING|DEPOSIT|WITHDRAWAL|EXPENSE, amount, date, category?, note?}
    PUT  entries/{id}               {amount, date, category?, note?}   (not for PURCHASE)
    POST entries/{id}/delete
    GET  salaries?month=YYYY-MM     payroll for the month
    POST salaries                   {employeeId, month, amount, date?, note?}
Also: `chargeCash` (default true) on `POST variants/{id}/stock` and on new variants; `salary` on employees;
`budgetType`, `dailyBudget` on campaigns; `cashBalance`, `statuses`, `profit.salaries`, `profit.expenses` on the dashboard.

## Checked
112 backend tests (7 new in FinanceIT, 1 new in CampaignIT) and 18 frontend tests pass. In the browser, on a
throwaway copy of the local database: dashboard (desktop and phone), cash box, salaries and ads form.
