# Testing Documentation — Chiro Fresh Delivery

## 1. Automated Test Summary

### Backend (`npm.cmd --prefix server test`)
**10 test files, 34 tests passing:**
- `tests/health.test.js` (2 tests): `/api/health` availability and 404 JSON fallback.
- `tests/migrations.test.js` (6 tests): 14 tables, UUID keys, constraints, triggers, atomic RPCs, RLS enabled everywhere, 2 MB JPG/PNG/WebP storage policy, `[SAMPLE DATA]` seed marker.
- `tests/auth.test.js` (6 tests): forbids `admin` self-registration, sets farmers/drivers `pending`, blocks suspended users (`403`), prevents self-promotion on `PATCH /api/auth/me`, admin approval & audit log creation.
- `tests/rls_security.test.js` (3 tests): verifies `401` unauthenticated and `403` cross-role/unapproved access denials across all protected endpoints, and validates SQL RLS rules against direct client tampering.
- `tests/products.test.js` (4 tests): public search hides sold-out listings, role guards on farmer product CRUD, farmer ownership checks, and signed image upload validation (JPG/PNG/WebP, max 2 MB).
- `tests/orders.test.js` (4 tests): single-farmer order enforcement, server price/kebele fee calculations, `idempotency_key` deduplication, stock checks, atomic `confirm_order_and_reserve_stock`, cancel stock restoration + wallet refund, and farmer rejection.
- `tests/payments.test.js` (2 tests): Chapa initialization, HMAC webhook signature check, `/verify` amount/currency/`tx_ref` validation, test wallet top-up, and non-negative balance guard.
- `tests/deliveries.test.js` (3 tests): suggested driver ranking (fewest active deliveries), payment-before-assignment enforcement, 6-digit delivery code verification + COD collection, failure stock restore + wallet refund, and notifications.
- `tests/admin_feedback.test.js` (2 tests): one rating per delivered order, admin-only guards, category/kebele CRUD, sales reports, settlement calculation/payout, and farmer settlement view.
- `tests/smart_features.test.js` (2 tests): market price board min/avg/max calculations and customer favorites CRUD.

### Frontend (`npm.cmd --prefix client test`)
**9 test files, 18 tests passing:**
- `src/pages/HomePage.test.jsx` (2 tests)
- `src/pages/AuthPages.test.jsx` (2 tests)
- `src/pages/BrowsePage.test.jsx` (2 tests)
- `src/pages/CartPage.test.jsx` (1 test)
- `src/pages/WalletPage.test.jsx` (1 test)
- `src/pages/DeliveryTracking.test.jsx` (2 tests)
- `src/pages/AdminDashboard.test.jsx` (2 tests)
- `src/pages/SmartFeatures.test.jsx` (4 tests)
- `src/utils/utils.test.js` (2 tests)

---

## 2. Concurrency & Load Testing

- **50-Concurrent-User Local Express Benchmark (`node tests/concurrency-check.mjs`):**
  - 50 concurrent simulated users × 5 requests each (**250 total requests** across `/health`, `/kebeles`, `/categories`, `/products`, `/products/market-prices`)
  - **Failures:** `0`
  - **95th percentile (`p95`) latency:** `143.92 ms` (target `< 3000 ms`)
  - **Max latency:** `160.87 ms`
- **k6 Load Test Script ([tests/k6/load-test.js](file:///d:/Chiro_Fresh_Delivery/tests/k6/load-test.js)):**
  - Configured for 50 virtual users (`p(95) < 3000 ms`, failure rate `< 1%`).
  - *Note:* `k6` CLI is not installed in the current Windows environment; run `k6 run -e API_BASE_URL=http://localhost:5000/api tests/k6/load-test.js` once `k6` is installed.
- **Live Supabase RLS Check ([tests/rls-live-check.mjs](file:///d:/Chiro_Fresh_Delivery/tests/rls-live-check.mjs)):**
  - Ready to run against your live Supabase project after applying migrations (`SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... node tests/rls-live-check.mjs`).

---

## 3. User Acceptance Testing (UAT) Checklist

| # | Role | Scenario | Expected Result |
|---|---|---|---|
| 1 | Guest / All | Switch language (`English`, `Afaan Oromoo`, `አማርኛ`) on 360 px mobile & desktop | All UI labels switch cleanly with no horizontal scroll overflow |
| 2 | Customer | Register, browse/search produce, add from 2nd farmer | Cart warns and offers replacing cart rather than mixing farmers |
| 3 | Customer | Place order with Chapa test number (`0900123456`) or Test Wallet | Server calculates total; webhook + `/verify` marks order `paid` |
| 4 | Farmer | Register (starts pending), approved by Admin, upload compressed photo (`<= 2 MB`), confirm order | Stock reserved atomically; low-stock alert shown when threshold reached |
| 5 | Admin | View suggested driver, assign paid/COD order, monitor charts, pay farmer settlement | Top driver ranked by fewest active deliveries; settlement marked `paid` |
| 6 | Driver | Confirm pickup, enter customer's 6-digit code to deliver (or record failure) | Code mismatch rejected; valid code completes delivery & collects COD; failure restores stock & refunds paid order |
| 7 | Customer | Rate delivered order once, click "Order again", print receipt | Rating saved once; "Order again" refills cart; receipt prints cleanly |
