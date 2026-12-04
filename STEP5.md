# Step 5: dashboard

## Database
No new migration. The dashboard only reads existing tables.

## Run
1. Backend tab: stop it (Ctrl+C), then start it again with the same export lines as before (AUTH.md).
2. Frontend tab: `npm run dev` reloads by itself.
3. Open "لوحة التحكم". The sample numbers are gone; everything comes from real orders.

## What it shows
- Range picker: today, last 7 days, last 30 days, or a custom from/to (Amman calendar days, both ends included).
- Ledger: new orders created in the range (and how many were cancelled), sales, ad cost, net profit.
- "Needs action now" strip (ignores the range): awaiting payment, preparing, shipped, pending delete requests.
- "How profit was calculated": each part of the formula on its own line, plus a warning when settled orders
  have no courier cost entered (profit looks higher than it really is until you fill it in on the order page).
- Pieces sold per model (delivered orders in the range), and pieces at or below their low-stock threshold.

## Rules (agreed with the owner, 2026-12-05)
- Net profit = Σ((sale − wholesale) × qty) of DELIVERED orders + Σ delivery fee − Σ courier cost
  (both over DELIVERED, RETURNED and REFUSED orders) − ad cost.
- An order counts on the day it reached its final state (DELIVERED / RETURNED / REFUSED), taken from the status
  history, not the day it was created. If a delivered order is later returned, it moves to the return day and
  then only counts its delivery fee against the courier cost.
- A campaign's cost is spread evenly over its days. A campaign without an end date runs until today, so its daily
  share shrinks as days pass and older ranges change a little. Set an end date when a campaign stops.
- Sales = sale value of pieces in delivered orders (delivery fees not included).
- Cancelled and deleted orders are left out of every money figure.

## API (admin only)
    GET /api/admin/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD    missing to = today, missing from = to

## Checked
Against a throwaway copy of the local database with test orders and campaigns: today, 7-day and 30-day figures
matched hand calculations, including a return at 23:30 Amman time landing on the right day, a refused order
counting only its fee, and both campaign kinds (with and without an end date).
