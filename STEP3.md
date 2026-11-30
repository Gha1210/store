# Step 3: catalog and inventory

No database change is needed: the tables already exist (local Docker and Supabase).

## Install
    cd ~/projects/store
    unzip -o ~/Downloads/store-step3-catalog.zip

This adds files under backend/ and frontend/ and REPLACES two frontend files:
frontend/src/app/admin/layout.tsx and frontend/src/app/api/proxy/[...path]/route.ts.

## Run
1. Backend tab: stop it (Ctrl+C), then start it again with the same export lines as before (AUTH.md).
2. Frontend tab: `npm run dev` (it reloads by itself; restart it if you stopped it).

## Try it (in the browser, logged in as admin)
1. "الموديلات" -> "+ موديل جديد": name, category, prices, one or two color/size rows with a quantity -> save.
2. On the product page: add a variant, press "تعديل المخزون" (add stock, then try a manual -1 with a note), press "السجل" to see the log.
3. "الجرد": see all variants, tick "المنخفض فقط".
4. Try a duplicate color + size on the same product: you should get a clear error.

## API quick check (optional)
    curl -s localhost:8080/api/admin/products -H "Authorization: Bearer $TOKEN"
