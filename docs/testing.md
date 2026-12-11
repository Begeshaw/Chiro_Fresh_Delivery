# Testing Documentation — Chiro Fresh Delivery

> Unit, API, RLS, and k6 load test reports will be documented here as each phase is verified.

## Phase 1 Baseline
- Server: `GET /api/health` and 404 fallback verified with Vitest + Supertest.
- Client: `HomePage` verified with Vitest + React Testing Library.

## Phase 2 Database Schema & RLS Checks
- Static SQL & migration structure verified in `server/tests/migrations.test.js` (14 tables, UUID keys, constraints, triggers, atomic RPCs, RLS enabled on all 14 tables, storage MIME/size caps, sample seed labeling).
- Live PostgreSQL/Supabase execution and cross-role RLS integration checks will run once a Supabase project is linked.

## Phase 3 Authentication, RBAC & Account Approval
- Server API tests (`server/tests/auth.test.js`): verifies self-registration rejects `admin`, farmers/drivers start `pending`, suspended users get `403`, `PATCH /api/auth/me` cannot elevate role/approval, non-admins are blocked from `/api/admin/*`, and admins can approve accounts.
- Client UI tests (`client/src/pages/AuthPages.test.jsx`): verifies registration role selector excludes `admin`, dynamically shows farmer fields, and `ProtectedRoute` redirects unauthenticated visitors to `/login`.

## Phase 4 Products, Image Upload & Catalogue
- Server API tests (`server/tests/products.test.js`): verifies public search hides sold-out products, unapproved farmers and customers are blocked from `/api/farmer/products`, farmer ownership is enforced on edits, and signed upload URL rejects non-JPG/PNG/WebP or `> 2 MB` files.
- Client UI tests (`client/src/pages/BrowsePage.test.jsx`): verifies produce card rendering, search query submission, and error/retry fallback.

## Phase 5 Cart, Ordering, Stock & Farmer Confirmation
- Server API tests (`server/tests/orders.test.js`): verifies single-farmer enforcement, server-side pricing & kebele fee calculation, idempotency deduplication, stock checks, atomic `confirm_order_and_reserve_stock` reservation, stock restoration + wallet refund on cancel, and farmer rejection.
- Client UI tests (`client/src/pages/CartPage.test.jsx`): verifies single-farmer cart warning and cart replacement flow.

## Phase 6 Payments & Test Wallet
- Server API tests (`server/tests/payments.test.js`): verifies Chapa payment initialization, webhook HMAC signature validation, server-to-server `/verify` checks rejecting mismatched amounts, valid verification marking order `paid`, test wallet top-up, and non-negative wallet balance enforcement.
- Client UI tests (`client/src/pages/WalletPage.test.jsx`): verifies wallet balance, ledger history, and test-mode top-up flow.

## Phase 7 Delivery Assignment, Tracking & Notifications
- Server API tests (`server/tests/deliveries.test.js`): verifies suggested-driver ranking, payment-before-assignment enforcement, pickup transition, 6-digit delivery code verification + COD collection, delivery failure stock restoration + wallet refund, and notifications.
- Client UI tests (`client/src/pages/DeliveryTracking.test.jsx`): verifies `OrderTimeline` progress/terminal states and `DriverDeliveriesPage` 6-digit code completion.

## Phase 8 Admin Dashboard, Reports, Settlements & Feedback
- Server API tests (`server/tests/admin_feedback.test.js`): verifies one-rating-per-delivered-order enforcement, admin-only guards, category/kebele management, aggregated sales/kebele reports, settlement calculation/payout, and farmer settlement view.
- Client UI tests (`client/src/pages/AdminDashboard.test.jsx`): verifies `AdminDashboardPage` metrics/order monitor and `FarmerSettlementsPage` sales summary.

## Phase 9 Translations & Smart Features
- Server API tests (`server/tests/smart_features.test.js`): verifies market price board min/avg/max calculations (excluding sold-out items) and customer favorites CRUD.
- Client UI tests (`client/src/pages/SmartFeatures.test.jsx`): verifies freshness badge ("Harvested today"), MarketBoardPage price display, FarmerProductsPage low-stock alert, and AdminCharts rendering.
