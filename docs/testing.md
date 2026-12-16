# Testing & Verification Guide

## 1. Automated Static Verification (`tests/verify-vanilla-app.mjs`)
Validates the converted HTML/CSS/Vanilla JS codebase:
- Syntax-checks every `.js` module with `node --check`.
- Parses every HTML file (`index.html` and all `pages/**/*.html`) and verifies every local `<link href>`, `<script src>`, `<img src>`, and `<a href>` resolves cleanly to an existing file.
- Scans all frontend files (`index.html`, `pages/`, `js/`, `css/`) to guarantee `SUPABASE_SERVICE_ROLE_KEY`, `CHAPA_SECRET_KEY`, `service_role`, and `.env` secrets are never leaked into client code.
- Confirms `supabase/migrations/0001`–`0005` and all 5 Edge Functions exist.

Run:
```bash
node tests/verify-vanilla-app.mjs
```

## 2. Live Database & RLS Verification (`tests/rls-live-check.mjs`)
Connects to live Supabase (`.env`) to verify:
- Anonymous users can read active kebeles/categories/products while private tables (`profiles`, `orders`, `wallet_entries`, `audit_logs`) are denied.
- Sample Customer, Farmer, Driver, and Admin logins enforce strict row-level ownership and cannot escalate `profiles.role` or `approval_status`.

Run:
```bash
node tests/rls-live-check.mjs
```

## 3. Manual End-to-End Walkthrough
Start `node scripts/serve.mjs`, open `http://localhost:5173`, and test with sample accounts (`SamplePass123!`):
1. Browse harvests on `/index.html`, `/pages/products.html`, and `/pages/market-board.html`; switch `EN / OM / AM`.
2. Sign in as `customer1.sample@chirofresh.local`, add produce to cart, checkout to a Chiro kebele (`cod`, `wallet`, or `chapa` sandbox).
3. Sign in as `farmer1.sample@chirofresh.local`, add/edit a product, confirm incoming order, and mark preparing.
4. Sign in as `admin.sample@chirofresh.local`, inspect Analytics charts, review farmer verifications, and assign an approved rider.
5. Sign in as `driver1.sample@chirofresh.local`, confirm pickup, mark out for delivery, and enter the customer's 6-digit handoff code.
