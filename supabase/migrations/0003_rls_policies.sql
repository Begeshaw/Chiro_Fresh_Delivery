-- ============================================================================
-- Migration 0003: Row Level Security (RLS) Policies & RPC Permissions
-- Every table has RLS enabled and explicit role-based access rules.
-- ============================================================================

-- Ensure Supabase roles have required schema & table privileges alongside RLS policies
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT ON public.kebeles, public.categories, public.products, public.feedback TO anon, authenticated;
GRANT SELECT, UPDATE ON public.profiles, public.notifications TO authenticated;
GRANT SELECT ON public.orders, public.order_items, public.payments, public.wallet_entries, public.deliveries, public.settlements, public.audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products, public.favorites TO authenticated;
GRANT INSERT ON public.feedback TO authenticated;

-- Enable RLS on all 14 tables
ALTER TABLE public.kebeles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. Kebeles
CREATE POLICY "kebeles_public_read_active" ON public.kebeles
  FOR SELECT USING (is_active = true OR public.is_admin(auth.uid()));

CREATE POLICY "kebeles_admin_manage" ON public.kebeles
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- 2. Categories
CREATE POLICY "categories_public_read_active" ON public.categories
  FOR SELECT USING (is_active = true OR public.is_admin(auth.uid()));

CREATE POLICY "categories_admin_manage" ON public.categories
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- 3. Profiles
CREATE POLICY "profiles_read_own_or_admin" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.is_admin(auth.uid()));

-- Privilege-escalation trigger prevents non-admins from modifying role or approval_status
CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
  FOR UPDATE USING (id = auth.uid() OR public.is_admin(auth.uid()))
  WITH CHECK (id = auth.uid() OR public.is_admin(auth.uid()));

-- 4. Products
-- Sold-out products are hidden from public ordering; farmers see all their own products
CREATE POLICY "products_read_public_or_owner_or_admin" ON public.products
  FOR SELECT USING (
    (is_active = true AND stock_qty > 0)
    OR farmer_id = auth.uid()
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "products_farmer_insert" ON public.products
  FOR INSERT WITH CHECK (
    farmer_id = auth.uid()
    AND public.is_approved_role(auth.uid(), 'farmer')
  );

CREATE POLICY "products_farmer_update_own" ON public.products
  FOR UPDATE USING (
    farmer_id = auth.uid()
    AND public.is_approved_role(auth.uid(), 'farmer')
  )
  WITH CHECK (
    farmer_id = auth.uid()
    AND public.is_approved_role(auth.uid(), 'farmer')
  );

CREATE POLICY "products_farmer_delete_own" ON public.products
  FOR DELETE USING (
    farmer_id = auth.uid()
    AND public.is_approved_role(auth.uid(), 'farmer')
  );

CREATE POLICY "products_admin_manage" ON public.products
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Break circular RLS checks between orders, order_items, and deliveries
CREATE OR REPLACE FUNCTION public.is_order_driver(p_order_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.deliveries
    WHERE order_id = p_order_id AND driver_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_order_customer_or_farmer(p_order_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.orders
    WHERE id = p_order_id AND (customer_id = p_user_id OR farmer_id = p_user_id)
  );
$$;

-- 5. Orders (mutations go through server service_role or SECURITY DEFINER RPCs)
CREATE POLICY "orders_read_participant_or_admin" ON public.orders
  FOR SELECT USING (
    customer_id = auth.uid()
    OR farmer_id = auth.uid()
    OR public.is_order_driver(orders.id, auth.uid())
    OR public.is_admin(auth.uid())
  );

-- 6. Order Items
CREATE POLICY "order_items_read_participant_or_admin" ON public.order_items
  FOR SELECT USING (
    public.is_order_customer_or_farmer(order_items.order_id, auth.uid())
    OR public.is_order_driver(order_items.order_id, auth.uid())
    OR public.is_admin(auth.uid())
  );

-- 7. Payments
CREATE POLICY "payments_read_own_or_admin" ON public.payments
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

-- 8. Wallet Entries (append-only ledger; server writes via service_role)
CREATE POLICY "wallet_entries_read_own_or_admin" ON public.wallet_entries
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

-- 9. Deliveries
CREATE POLICY "deliveries_read_participant_or_admin" ON public.deliveries
  FOR SELECT USING (
    driver_id = auth.uid()
    OR public.is_order_customer_or_farmer(deliveries.order_id, auth.uid())
    OR public.is_admin(auth.uid())
  );

-- 10. Settlements
CREATE POLICY "settlements_read_farmer_or_admin" ON public.settlements
  FOR SELECT USING (farmer_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY "settlements_admin_manage" ON public.settlements
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- 11. Feedback (one rating per delivered order)
CREATE POLICY "feedback_public_read" ON public.feedback
  FOR SELECT USING (true);

CREATE POLICY "feedback_customer_insert_delivered" ON public.feedback
  FOR INSERT WITH CHECK (
    customer_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = feedback.order_id
        AND o.customer_id = auth.uid()
        AND o.farmer_id = feedback.farmer_id
        AND o.status = 'delivered'
    )
  );

-- 12. Favorites
CREATE POLICY "favorites_customer_manage_own" ON public.favorites
  FOR ALL USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid());

-- 13. Notifications
CREATE POLICY "notifications_read_own_or_admin" ON public.notifications
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 14. Audit Logs
CREATE POLICY "audit_logs_admin_read" ON public.audit_logs
  FOR SELECT USING (public.is_admin(auth.uid()));

-- ============================================================================
-- Restrict sensitive SECURITY DEFINER RPC functions to service_role only
-- ============================================================================
REVOKE ALL ON FUNCTION public.confirm_order_and_reserve_stock(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_order_stock(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_wallet_entry(uuid, uuid, text, numeric, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.confirm_order_and_reserve_stock(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_order_stock(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_wallet_entry(uuid, uuid, text, numeric, text, text) TO service_role;
