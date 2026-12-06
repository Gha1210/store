# AYLA Store

One Next.js 16 app (`frontend/`) holds the shop, the admin and staff screens, and the store API
(`frontend/src/server`, Node.js). Data lives in MySQL/MariaDB (Hostinger's databases in production).
Schema = `frontend/db/migrations/V<n>__*.sql`; the app applies new ones on its first request after a start.
Never edit an applied migration; add the next `V<n>__...sql` instead.

## One-time setup (Mac)

```bash
brew install node git
```
Also install **Docker Desktop**, then open it once. For the API tests also install Java 21 and Maven.

## Run

```bash
docker compose up -d                       # local MariaDB on :3307
cp frontend/.env.local.example frontend/.env.local   # then fill JWT_SECRET, ADMIN_PHONE, ADMIN_PASSWORD
cd frontend && npm install && npm run dev
open http://localhost:3000
```
The screens reach the API through `/api/proxy/...` (staff/admin, adds the login cookie) and `/api/shop/...` (shop).
The admin home shows "الخادم متصل" when the API and database answer.

Inspect the DB with DBeaver: host `localhost`, port `3307`, db/user/password `store` (MariaDB).

## Tests
See [TESTING.md](TESTING.md): `npm test` in `frontend/`, and `mvn test` in `api-tests/` (needs Docker running).

## Deploy
See [DEPLOY.md](DEPLOY.md): Hostinger Node.js web app + Hostinger MySQL.
