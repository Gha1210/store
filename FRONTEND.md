# Step 2: Next.js admin frontend (login + admin layout)

Run these in a NEW Terminal tab (the backend keeps running in its own tab).

## 1. Create the Next.js project (once)

    cd ~/projects/store
    npx create-next-app@latest frontend --ts --app --eslint --src-dir --import-alias "@/*" --no-tailwind --use-npm --yes

(If it asks questions anyway, accept the defaults, but answer No to Tailwind.)

## 2. Copy our files over it

    cd ~/projects/store
    unzip -o ~/Downloads/store-step2-frontend.zip

## 3. Run (stop any running `npm run dev` first with Ctrl+C)

    cd frontend
    cp .env.local.example .env.local
    npm run dev

Open http://localhost:3000 and log in with the admin phone and password you set for the backend.

The backend must be running in the other tab (see AUTH.md). The dashboard header shows "الخادم: متصل" when the frontend can reach it.

## How it works
- The login page posts to /api/auth/login (a Next route). It calls the backend and stores the token in an httpOnly cookie.
- Pages under /admin check the session on the server and redirect to /login if needed.
- Browser code reaches the backend only through /api/proxy/..., which adds the token. The backend still enforces all role rules.
- This site accepts the ADMIN role only for now (employee screens come later).
