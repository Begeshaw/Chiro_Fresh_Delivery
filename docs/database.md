# Database Documentation — Chiro Fresh Delivery

## 1. Overview

The database runs on **Supabase PostgreSQL** and enforces business rules and access control directly at the database layer using constraints, triggers, atomic PL/pgSQL functions, and **Row Level Security (RLS)** on all **14 tables**.

Migrations live in [supabase/migrations/](file:///d:/Chiro_Fresh_Delivery/supabase/migrations):
- [0001_initial_schema.sql](file:///d:/Chiro_Fresh_Delivery/supabase/migrations/0001_initial_schema.sql) — 14 tables, check constraints, foreign keys, indexes, Realtime publication.
- [0002_business_rules_and_functions.sql](file:///d:/Chiro_Fresh_Delivery/supabase/migrations/0002_business_rules_and_functions.sql) — Auth signup trigger, privilege-escalation guard, single-farmer trigger, order status machine trigger, append-only wallet trigger, atomic stock & wallet RPCs.
- [0003_rls_policies.sql](file:///d:/Chiro_Fresh_Delivery/supabase/migrations/0003_rls_policies.sql) — Enables RLS on all 14 tables, defines per-role policies, restricts sensitive RPC execution to `service_role`.
- [0004_storage_policies.sql](file:///d:/Chiro_Fresh_Delivery/supabase/migrations/0004_storage_policies.sql) — Configures `product-images` bucket (`JPG`/`PNG`/`WebP`, max `2 MB`) and folder-scoped farmer storage policies.
- [seed.sql](file:///d:/Chiro_Fresh_Delivery/supabase/seed.sql) — Clearly labeled `[SAMPLE DATA]` for Chiro City kebeles, categories, sample accounts, and sample produce.

---

## 2. Entity Relationship Summary

```mermaid
erDiagram
    kebeles ||--o{ profiles : "resides in"
    kebeles ||--o{ orders : "delivers to"
    categories ||--o{ products : "categorizes"
    profiles ||--o{ products : "farmer lists"
    profiles ||--o{ orders : "customer places"
    profiles ||--o{ orders : "farmer fulfills"
    orders ||--|{ order_items : "contains"
    products ||--o{ order_items : "referenced by"
    orders ||--o{ payments : "paid via"
    profiles ||--o{ wallet_entries : "owns ledger"
    orders ||--o| deliveries : "assigned to"
    profiles ||--o{ deliveries : "driver delivers"
    profiles ||--o{ settlements : "farmer receives"
    orders ||--o| feedback : "rated once"
    profiles ||--o{ favorites : "saves"
    products ||--o{ favorites : "saved in"
    profiles ||--o{ notifications : "receives"
    profiles ||--o{ audit_logs : "actor"
```

---

## 3. Tables (14 Total)

| # | Table | Purpose | Key Constraints |
|---|---|---|---|
| 1 | `kebeles` | Chiro City neighborhoods & delivery fees | `delivery_fee >= 0`, unique `name` |
| 2 | `categories` | Produce categories | Unique `name` and `slug` |
| 3 | `profiles` | Extends `auth.users` with role & approval | `role IN (customer, farmer, delivery, admin)`, `approval_status IN (pending, approved, suspended)` |
| 4 | `products` | Farmer produce listings | `price > 0`, `stock_qty >= 0`, allowed `unit` list |
| 5 | `orders` | Single-farmer orders | `total_amount = subtotal + delivery_fee`, unique `idempotency_key`, 6-digit `delivery_code` |
| 6 | `order_items` | Line items with price snapshot | `unit_price > 0`, `quantity > 0`, `line_total = unit_price * quantity` |
| 7 | `payments` | Chapa / Wallet / COD attempts | Unique `tx_ref`, `currency = 'ETB'`, `amount > 0` |
| 8 | `wallet_entries` | Append-only test wallet ledger | `balance_after >= 0`, `UPDATE`/`DELETE` blocked by trigger |
| 9 | `deliveries` | Driver assignment & completion | One delivery per `order_id` (`UNIQUE`) |
| 10 | `settlements` | Farmer payout periods | `net_amount = gross_amount - platform_fee` |
| 11 | `feedback` | Post-delivery customer rating | Unique `order_id` (one rating per delivered order), `rating` 1–5 |
| 12 | `favorites` | Saved products per customer | Unique `(customer_id, product_id)` |
| 13 | `notifications` | Real-time in-app alerts | Enabled on `supabase_realtime` |
| 14 | `audit_logs` | Admin & security audit trail | Readable by `admin` only |

---

## 4. Defense Talking Points (Business Rules in SQL)

1. **No Self-Promotion to Admin:** `handle_new_auth_user()` ignores any `admin` role during registration (defaults to `customer`). `guard_profile_privilege_escalation()` blocks any non-admin client from modifying `role` or `approval_status`.
2. **Atomic Stock Reservation:** `confirm_order_and_reserve_stock(order_id, farmer_id)` locks the order and product rows (`FOR UPDATE`), checks stock, decrements `stock_qty`, and confirms the order inside a single transaction—preventing race conditions if two customers buy the last item at the same time.
3. **Strict Status Machine:** `enforce_order_status_transition()` allows only valid transitions (`pending -> confirmed -> assigned -> picked_up -> delivered`, plus `rejected`, `cancelled`, `failed`) and blocks moving to `assigned` unless paid (or Cash on Delivery).
4. **Append-Only Wallet:** `prevent_wallet_entry_mutation()` blocks updates/deletes on `wallet_entries`, and `record_wallet_entry()` uses a per-user transaction advisory lock + `balance_after >= 0` check so balances never go negative.
5. **RLS Everywhere:** All 14 tables have `ENABLE ROW LEVEL SECURITY`, and sensitive RPC functions are revoked from `anon` and `authenticated` so only the Express backend (`service_role`) can invoke them.
