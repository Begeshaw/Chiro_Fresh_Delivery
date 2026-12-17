-- Run in Supabase SQL Editor to immediately fix:
-- "infinite recursion detected in policy for relation deliveries"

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

DROP POLICY IF EXISTS "orders_read_participant_or_admin" ON public.orders;
CREATE POLICY "orders_read_participant_or_admin" ON public.orders
  FOR SELECT USING (
    customer_id = auth.uid()
    OR farmer_id = auth.uid()
    OR public.is_order_driver(orders.id, auth.uid())
    OR public.is_admin(auth.uid())
  );

DROP POLICY IF EXISTS "order_items_read_participant_or_admin" ON public.order_items;
CREATE POLICY "order_items_read_participant_or_admin" ON public.order_items
  FOR SELECT USING (
    public.is_order_customer_or_farmer(order_items.order_id, auth.uid())
    OR public.is_order_driver(order_items.order_id, auth.uid())
    OR public.is_admin(auth.uid())
  );

DROP POLICY IF EXISTS "deliveries_read_participant_or_admin" ON public.deliveries;
CREATE POLICY "deliveries_read_participant_or_admin" ON public.deliveries
  FOR SELECT USING (
    driver_id = auth.uid()
    OR public.is_order_customer_or_farmer(deliveries.order_id, auth.uid())
    OR public.is_admin(auth.uid())
  );
