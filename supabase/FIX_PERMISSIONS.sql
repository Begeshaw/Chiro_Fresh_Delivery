-- Run this once in Supabase SQL Editor to grant table permissions to Supabase API roles
-- and fix GoTrue token columns on the sample auth users.
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT ON public.kebeles, public.categories, public.products, public.feedback TO anon, authenticated;
GRANT SELECT, UPDATE ON public.profiles, public.notifications TO authenticated;
GRANT SELECT ON public.orders, public.order_items, public.payments, public.wallet_entries, public.deliveries, public.settlements TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.products, public.favorites TO authenticated;
GRANT INSERT ON public.feedback TO authenticated;

-- Fix GoTrue NULL token columns on sample users if created via SQL seed
UPDATE auth.users
SET
  confirmation_token = COALESCE(confirmation_token, ''),
  recovery_token = COALESCE(recovery_token, ''),
  email_change_token_new = COALESCE(email_change_token_new, ''),
  email_change = COALESCE(email_change, '')
WHERE email LIKE '%.sample@chirofresh.local';
