# Edge Functions API Reference

All privileged server-side operations run inside **Supabase Deno Edge Functions** (`supabase/functions/*`) using `SUPABASE_SERVICE_ROLE_KEY` exclusively server-side. Every authenticated request passes `Authorization: Bearer <access_token>`.

## 1. `auth-register` (`POST`)
- **Purpose:** Creates non-privileged `customer`, `farmer`, or `delivery` accounts server-side (`admin` role is explicitly rejected with `403`).
- **Behavior:** Forces `approval_status = 'approved'` for customers and `approval_status = 'pending'` for farmers and delivery riders regardless of client input.

## 2. `orders` (`GET`, `POST`)
- **`GET ?order_id=<uuid>`:** Returns full order details, `order_items`, `order_status_history`, and delivery info to authorized order participants or admins (hides customer `delivery_code` from unrelated roles).
- **`POST { action: 'create', ... }`:** Validates kebele and items, enforces single-farmer-per-order (`MULTI_FARMER_NOT_ALLOWED`), computes totals from authoritative DB prices/fees, supports idempotency key, validates payment method (`cod`, `wallet`, `chapa`, `telebirr`, `cbe_birr`), debits wallet atomically when `wallet` is chosen, and writes `order_status_history`.
- **`POST { action: 'farmer_confirm' }`:** Runs RPC `confirm_order_and_reserve_stock` inside PostgreSQL transaction to prevent overselling.
- **`POST { action: 'farmer_preparing' }`:** Transitions confirmed order to `preparing`.
- **`POST { action: 'farmer_reject', rejection_reason }` / `{ action: 'cancel', reason }`:** Cancels pending/confirmed orders, runs `restore_order_stock` if confirmed, and refunds prepaid wallet/online payments.

## 3. `deliveries` (`GET`, `POST`)
- **`GET` (Admin):** Lists approved available drivers ranked by lowest active assignment load (`suggested: true` on lowest load).
- **`POST { action: 'assign', order_id, driver_id }`:** Assigns driver to ready confirmed/preparing order.
- **`POST { action: 'pickup', order_id }`:** Rider confirms pickup (`picked_up`).
- **`POST { action: 'out_for_delivery', order_id }`:** Rider marks `out_for_delivery` and notifies customer.
- **`POST { action: 'deliver', order_id, delivery_code }`:** Verifies 6-digit `delivery_code`, marks order & delivery `delivered`, and marks COD payment `paid`.
- **`POST { action: 'fail', order_id, failure_reason }`:** Records failure, restores stock, refunds prepaid payments.

## 4. `payments` (`GET`, `POST`)
- **`GET ?action=wallet`:** Returns customer wallet balance (computed from `wallet_entries`) and transaction ledger.
- **`POST { action: 'topup', amount }`:** Credits internal test-mode wallet ledger with idempotency reference.
- **`POST { action: 'initialize', order_id, provider }`:** Initializes Chapa/Telebirr/CBE Birr sandbox payment session (`tx_ref`), returning redirect checkout URL or sandbox simulation completion reference.
- **`POST { action: 'verify', tx_ref }`:** Verifies transaction server-side and marks order `payment_status = 'paid'` without trusting client claims.

## 5. `admin-ops` (`GET`, `POST`)
- **`GET`:** Computes live aggregate telemetry (user role counts, product counts, delivered sales, orders by status, top products, kebele demand, daily sales).
- **`POST { action: 'update_user_status', user_id, approval_status }`:** Approves or suspends non-self users with `audit_logs` entry.
- **`POST { action: 'review_verification', verification_id, decision, rejection_reason }`:** Approves/rejects `farmer_verifications` and approves profile when accepted.
- **`POST { action: 'create_settlement' | 'pay_settlement', ... }`:** Creates/pays farmer payout settlements with audit logging.
