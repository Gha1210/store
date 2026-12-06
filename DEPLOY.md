# Deploying AYLA Store

Everything runs on the Hostinger plan already paid for: no other service.

| Part | Where | Notes |
|---|---|---|
| Website + store API | Hostinger → Websites → **Web Apps** (Node.js), from GitHub | One Next.js app: `frontend/` |
| Database | Hostinger → MySQL Databases (MariaDB) | The app creates every table on its first request |
| Product photos | The app's `uploads/` folder, or Supabase Storage | See "Photos" below |

Order: database → web app → domain.

## 1. Database (Hostinger)

1. **Databases → Management**: the database `u868936103_store` exists. Note its user, password and host.
   The web app runs on Hostinger too, so it reaches the database without opening **Remote MySQL** to anyone.
2. Leave the database empty. On its first request the app creates every table, the categories and the
   settings (`frontend/db/migrations`), then the first admin from `ADMIN_PHONE` / `ADMIN_PASSWORD`.

## 2. Web app (Hostinger → Websites → Web Apps)

1. **Create site → Web App**, connect GitHub and pick the `store` repository, branch `main`.
2. Build settings: framework **Next.js**, root directory **`frontend`**, Node **22**,
   build `npm run build`, start `npm start`.
3. Environment variables:

   | Name | Value |
   |---|---|
   | `DB_HOST` | the database host from step 1 (often `localhost` from inside Hostinger) |
   | `DB_PORT` | `3306` |
   | `DB_NAME` | `u868936103_store` |
   | `DB_USER` | the database user |
   | `DB_PASSWORD` | the database password (type it yourself in the panel) |
   | `JWT_SECRET` | 64+ random characters. Never change it, or everybody gets logged out |
   | `ADMIN_PHONE` | the owner's phone, e.g. `07XXXXXXXX` |
   | `ADMIN_PASSWORD` | 10+ characters; only used while no admin exists |
   | `ADMIN_NAME` | the owner's name |
   | `SITE_URL` | `https://aylagroup.shop` |

4. Deploy. When it is live, log in at `/login` with `ADMIN_PHONE` / `ADMIN_PASSWORD`. The admin home shows
   "الخادم متصل" when the database answers. Then change the password from the account page.

Emergency way back in (every admin forgot their password): add `ADMIN_RESET=true`, redeploy, log in with
`ADMIN_PHONE` / `ADMIN_PASSWORD`, then remove `ADMIN_RESET` straight away.

## 3. Domain

In the web app's settings, connect `aylagroup.shop` (and `www`). Hostinger sets the DNS and the HTTPS
certificate because the domain is in the same account.

## Photos

Without Supabase settings, uploaded photos are saved in the app's `uploads/` folder and served at
`/uploads/...`. If Hostinger rebuilds the app from scratch on a deploy and that folder is lost, set
`UPLOAD_DIR` to a folder outside the app (for example in the home directory), or use Supabase Storage with
`SUPABASE_URL`, `SUPABASE_SERVICE_KEY` and `SUPABASE_BUCKET` (its free plan is enough).

## Updates

Push to `main`; Hostinger rebuilds and restarts the app. New `V<n>__*.sql` migrations run on the first request
after the restart.
