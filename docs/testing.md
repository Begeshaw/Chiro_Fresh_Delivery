# Testing & Verification Guide

## 1. Automated Static Verification (`tests/verify-vanilla-app.mjs`)
Validates the HTML/CSS/Vanilla JS codebase:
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
- Anonymous inserts into `orders` fail under RLS.

Run:
```bash
node tests/rls-live-check.mjs
```

## 3. Manual End-to-End Walkthrough
Start `node scripts/serve.mjs` and open `http://localhost:5173`:
1. Browse harvests on `/index.html`, `/pages/products.html`, and `/pages/market-board.html`; switch `EN / OM / AM`.
2. Self-register Customer, Farmer, and Delivery accounts via `/pages/register.html`.
3. Sign in as Administrator (`pages/login.html`) to approve pending Farmers/Riders, inspect Analytics charts, and assign deliveries.
4. Sign in as Customer, add produce to cart, calculate delivery fee, and pay via eBirr (`*889#`), Telebirr (`*127#`), CBE Birr (`*847#`), Chapa, Wallet, or Cash on Delivery.
5. Sign in as Farmer to confirm/prepare orders and manage produce; sign in as Delivery Rider to complete delivery using the customer's 6-digit handoff code.
