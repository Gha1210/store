# Tests

Two suites, run by hand for now. A GitHub Actions workflow that runs them on every push is ready in
`.github/workflows/tests.yml` but not pushed yet: the GitHub token in use needs the `workflow` permission first.

## Backend (Java)
Needs Docker running (Docker Desktop). The tests start their own empty PostgreSQL 16 in Docker, apply the
real Flyway migrations, and remove it at the end. Your local `store` database is never touched.

    cd backend
    mvn test

Same Java/Maven setup as running the backend (see AUTH.md). The first run downloads the PostgreSQL image.

What is covered (`backend/src/test/java/com/store/`):
- `user/PhonesTest`: every phone format we accept, including Arabic digits.
- `auth/AuthIT`: login, wrong password, blocked/deleted users, employees kept out of `/api/admin`.
- `catalog/CatalogIT`: products, duplicate variants (m/M, extra spaces), price rules, stock restock/adjust rules,
  never below zero, search, soft delete, image uploads.
- `order/OrderIT`: stock taken on create, overselling refused, two people racing for the last piece, edits move
  only the difference, prices snapshotted, lock after shipping, status flow, cancel/return/refuse/delete put
  stock back exactly once, CliQ payment flow, employee delete requests and admin approval, list filters.
- `staff/StaffIT`, `ads/CampaignIT`, `notes/NoteIT`, `settings/SettingsIT`: employee accounts, blocking,
  schedules, leave rules, campaign stats and delete rule, notes with a hide date, settings and password change.
- `staff/StaffAreaIT`: the employee API never carries wholesale prices or costs, orders entered by staff are
  marked as theirs, status and payment rules for staff (only the admin undoes a payment), courier notes vs cost,
  delete requests and their answers, leave requests and withdrawing them, the home screen.
- `dashboard/DashboardIT`: the profit formula, profit on the delivery/return day, Amman midnight, ad cost spread
  over campaign days, open campaigns, top models, low stock, pipeline.

Every order test also checks that each variant's stock still equals the sum of its stock log.

Run one class: `mvn test -Dtest=OrderIT`. One test: `mvn test -Dtest=OrderIT#editMovesOnlyTheDifferenceInStock`.

## Frontend (TypeScript)
    cd frontend
    npm test            # once
    npm run test:watch  # re-runs on save

Covers the helpers in `src/lib`: reading numbers typed with Arabic digits, price checks, WhatsApp links,
colour swatches, dashboard date ranges (Amman days) and number formatting.

## Adding a test
- Backend API test: extend `IntegrationTest`. Each test starts with an empty store plus one admin
  (`adminGet/adminPost/...`) and one employee (`staffGet`). Helpers: `product(...)`, `createOrder(...)`,
  `status(...)`, `stock(variantId)`.
- Frontend: put `something.test.ts` next to the file in `src/lib`.
