# Database Schema & RLS Reference

Migrations live sequentially in `supabase/migrations/`:

1. `0001_initial_schema.sql` — Core tables (`kebeles`, `categories`, `profiles`, `products`, `orders`, `order_items`, `payments`, `wallet_entries`, `deliveries`, `settlements`, `feedback`, `favorites`, `notifications`, `audit_logs`), helper functions (`is_admin`, `is_approved_role`), privilege-escalation prevention trigger on `profiles`, atomic RPCs (`confirm_order_and_reserve_stock`, `restore_order_stock`, `record_wallet_entry`), and sequence generators.
2. `0002_business_rules_and_functions.sql` — `auth.users` -> `public.profiles` trigger and Supabase Realtime publication on `notifications` and `orders`.
3. `0003_rls_policies.sql` — Row Level Security policies across all 14 core tables plus schema grants and `REVOKE`/`GRANT` lock-down of sensitive `SECURITY DEFINER` RPCs to `service_role`.
4. `0004_storage_policies.sql` — Public `product-images` storage bucket (2 MB max, JPG/PNG/WebP) with farmer-scoped upload/delete policies.
5. `0005_prompt_extensions.sql` — Adds `preparing` and `out_for_delivery` order statuses, `carts`, `cart_items`, `farmer_verifications`, `order_status_history` + audit trigger, safe public views (`public_farmer_profiles`, `public_feedback`), and private `verification-docs` bucket (5 MB max, JPG/PNG/WebP/PDF) readable only by the owning farmer or admins.

`supabase/ALL_IN_ONE_SETUP.sql` consolidates `0001` through `0005` + sample Chiro City seed data into one idempotent setup script.
