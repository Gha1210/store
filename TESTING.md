# Tests

Two suites. `.github/workflows/tests.yml` runs both on every push once it is in GitHub (pushing it needs a token
with the `workflow` permission).

## API (`api-tests/`, Java + JUnit)
Needs Docker running (Docker Desktop), Java 21, Maven and `npm install` done in `frontend/`. The tests start
their own empty MariaDB 11.4 in Docker and the Node API (`frontend/src/server`, via `npx tsx
src/server/standalone.ts`) with `STORE_TEST_HOOKS=1`, then call it over HTTP. Your local `store` database is
never touched. The API's output goes to `api-tests/target/node-api.log`.

    cd api-tests
    mvn test

These are the tests the old Spring Boot backend had, kept unchanged so the Node API answers exactly the same.

What is covered (`api-tests/src/test/java/com/store/`):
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

Covers the helpers in `src/lib` and `src/server/util.ts` (every phone format we accept, including Arabic digits): reading numbers typed with Arabic digits, price checks, WhatsApp links,
colour swatches, dashboard date ranges (Amman days) and number formatting.

## Adding a test
- API test: extend `IntegrationTest` in `api-tests`. Each test starts with an empty store plus one admin
  (`adminGet/adminPost/...`) and one employee (`staffGet`). Helpers: `product(...)`, `createOrder(...)`,
  `status(...)`, `stock(variantId)`.
- Unit test: put `something.test.ts` next to the file in `src/lib` or `src/server`.
