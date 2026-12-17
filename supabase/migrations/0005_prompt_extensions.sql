-- ============================================================================
-- Migration 0005: Extensions for Vanilla HTML/CSS/JS + Edge Functions
-- Adds: carts, cart_items, farmer_verifications, order_status_history,
--       private verification-docs storage bucket, safe public views,
--       and expanded order statuses (preparing, out_for_delivery).
-- ============================================================================

-- 1. Expand order statuses to include 'preparing' and 'out_for_delivery'
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check
  CHECK (status IN (
    'pending', 'confirmed', 'preparing', 'assigned', 'picked_up',
    'out_for_delivery', 'delivered', 'rejected', 'cancelled', 'failed'
  ));

CREATE OR REPLACE FUNCTION public.enforce_order_status_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_valid boolean := false;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  CASE OLD.status
    WHEN 'pending' THEN
      v_valid := NEW.status IN ('confirmed', 'rejected', 'cancelled');
    WHEN 'confirmed' THEN
      v_valid := NEW.status IN ('preparing', 'assigned', 'cancelled');
    WHEN 'preparing' THEN
      v_valid := NEW.status IN ('assigned', 'cancelled');
    WHEN 'assigned' THEN
      v_valid := NEW.status IN ('picked_up', 'cancelled', 'failed');
    WHEN 'picked_up' THEN
      v_valid := NEW.status IN ('out_for_delivery', 'delivered', 'failed');
    WHEN 'out_for_delivery' THEN
      v_valid := NEW.status IN ('delivered', 'failed');
    ELSE
      v_valid := false;
  END CASE;

  IF NOT v_valid THEN
    RAISE EXCEPTION 'Invalid order status transition: % -> %', OLD.status, NEW.status;
  END IF;

  IF NEW.status = 'assigned'
     AND NEW.payment_method IN ('chapa', 'telebirr', 'ebirr', 'cbe_birr', 'wallet')
     AND NEW.payment_status <> 'paid' THEN
    RAISE EXCEPTION 'Cannot assign delivery before online or wallet payment succeeds';
  END IF;

  RETURN NEW;
END;
$$;

-- 1b. Expand payment_method & provider CHECK constraints for Ethiopian mobile/USSD channels
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('chapa', 'telebirr', 'ebirr', 'cbe_birr', 'wallet', 'cod'));

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_provider_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_provider_check
  CHECK (provider IN ('chapa', 'telebirr', 'ebirr', 'cbe_birr', 'wallet', 'cod'));

-- 1c. Preserve extended signup fields (kebele_id, farm_name, farm_location, vehicle_type) on self-registration
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requested_role text;
  v_role text;
  v_approval text;
  v_full_name text;
  v_kebele uuid;
BEGIN
  v_requested_role := COALESCE(NEW.raw_user_meta_data->>'role', 'customer');

  IF v_requested_role IN ('farmer', 'delivery') THEN
    v_role := v_requested_role;
    v_approval := 'pending';
  ELSE
    v_role := 'customer';
    v_approval := 'approved';
  END IF;

  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(COALESCE(NEW.email, 'User'), '@', 1)
  );

  BEGIN
    v_kebele := NULLIF(trim(NEW.raw_user_meta_data->>'kebele_id'), '')::uuid;
  EXCEPTION WHEN OTHERS THEN
    v_kebele := NULL;
  END;

  INSERT INTO public.profiles (id, full_name, phone, role, approval_status, kebele_id, farm_name, farm_location, vehicle_type)
  VALUES (
    NEW.id,
    v_full_name,
    NULLIF(trim(NEW.raw_user_meta_data->>'phone'), ''),
    v_role,
    v_approval,
    v_kebele,
    NULLIF(trim(NEW.raw_user_meta_data->>'farm_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'farm_location'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'vehicle_type'), '')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 2. Persistent Shopping Carts (one farmer per cart)
CREATE TABLE IF NOT EXISTS public.carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  farmer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cart_items_unique_product UNIQUE (cart_id, product_id)
);

DROP TRIGGER IF EXISTS trg_carts_updated_at ON public.carts;
CREATE TRIGGER trg_carts_updated_at
  BEFORE UPDATE ON public.carts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Farmer Verifications (private KYC/farm documents reviewed by Admin)
CREATE TABLE IF NOT EXISTS public.farmer_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  national_id_or_license text NOT NULL CHECK (char_length(trim(national_id_or_license)) >= 3),
  farm_size_hectares numeric(8, 2) CHECK (farm_size_hectares IS NULL OR farm_size_hectares >= 0),
  document_path text,
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_farmer_verifications_updated_at ON public.farmer_verifications;
CREATE TRIGGER trg_farmer_verifications_updated_at
  BEFORE UPDATE ON public.farmer_verifications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Order Status History (automatic audit trail on orders)
CREATE TABLE IF NOT EXISTS public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  old_status text,
  new_status text NOT NULL,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order
  ON public.order_status_history(order_id, created_at ASC);

CREATE OR REPLACE FUNCTION public.log_order_status_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.order_status_history (order_id, old_status, new_status, changed_by)
    VALUES (NEW.id, NULL, NEW.status, NEW.customer_id);
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.order_status_history (order_id, old_status, new_status, changed_by)
    VALUES (NEW.id, OLD.status, NEW.status, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_status_history ON public.orders;
CREATE TRIGGER trg_orders_status_history
  AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.log_order_status_history();

-- 5. Safe Public Read Views (exposes non-PII farmer & feedback summaries without exposing phone/email)
CREATE OR REPLACE VIEW public.public_farmer_profiles AS
SELECT id, full_name, farm_name, farm_location
FROM public.profiles
WHERE role = 'farmer' AND approval_status = 'approved';

CREATE OR REPLACE VIEW public.public_feedback AS
SELECT
  f.id,
  f.order_id,
  f.farmer_id,
  f.rating,
  f.comment,
  f.created_at,
  c.full_name AS customer_name,
  COALESCE(fm.farm_name, fm.full_name) AS farm_name
FROM public.feedback f
JOIN public.profiles c ON c.id = f.customer_id
JOIN public.profiles fm ON fm.id = f.farmer_id;

-- 6. Enable RLS & Grants on New Tables and Views
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT ON public.public_farmer_profiles, public.public_feedback TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.carts, public.cart_items, public.favorites TO authenticated;
GRANT SELECT, INSERT ON public.farmer_verifications TO authenticated;
GRANT SELECT ON public.order_status_history, public.audit_logs TO authenticated;

DROP POLICY IF EXISTS "carts_customer_manage_own" ON public.carts;
CREATE POLICY "carts_customer_manage_own" ON public.carts
  FOR ALL USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid());

DROP POLICY IF EXISTS "cart_items_customer_manage_own" ON public.cart_items;
CREATE POLICY "cart_items_customer_manage_own" ON public.cart_items
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.customer_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.customer_id = auth.uid())
  );

DROP POLICY IF EXISTS "farmer_verifications_own_read" ON public.farmer_verifications;
CREATE POLICY "farmer_verifications_own_read" ON public.farmer_verifications
  FOR SELECT USING (farmer_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "farmer_verifications_own_insert" ON public.farmer_verifications;
CREATE POLICY "farmer_verifications_own_insert" ON public.farmer_verifications
  FOR INSERT WITH CHECK (farmer_id = auth.uid());

DROP POLICY IF EXISTS "farmer_verifications_admin_manage" ON public.farmer_verifications;
CREATE POLICY "farmer_verifications_admin_manage" ON public.farmer_verifications
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- 6b. Break circular RLS recursion between orders, order_items, deliveries, and order_status_history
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

DROP POLICY IF EXISTS "order_status_history_read_participant" ON public.order_status_history;
CREATE POLICY "order_status_history_read_participant" ON public.order_status_history
  FOR SELECT USING (
    public.is_order_customer_or_farmer(order_status_history.order_id, auth.uid())
    OR public.is_order_driver(order_status_history.order_id, auth.uid())
    OR public.is_admin(auth.uid())
  );

-- 7. Private Storage Bucket for Farmer Verification Documents (never public)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'verification-docs',
  'verification-docs',
  false,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "verification_docs_owner_insert" ON storage.objects;
CREATE POLICY "verification_docs_owner_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'verification-docs'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "verification_docs_owner_or_admin_read" ON storage.objects;
CREATE POLICY "verification_docs_owner_or_admin_read" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'verification-docs'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin(auth.uid())
    )
  );

-- 8. Server-side PostgreSQL Checkout & Mobile Money/USSD RPCs (SECURITY DEFINER)
-- Lets verified customers place orders with authoritative DB totals even before Edge Functions are deployed.
CREATE OR REPLACE FUNCTION public.generate_order_number()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_date text := to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD');
  v_rand text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
BEGIN
  RETURN 'CHIRO-' || v_date || '-' || v_rand;
END;
$$;

CREATE OR REPLACE FUNCTION public.place_customer_order_rpc(
  p_kebele_id uuid,
  p_delivery_address text,
  p_customer_phone text,
  p_payment_method text,
  p_idempotency_key text,
  p_notes text,
  p_items jsonb
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_existing public.orders%ROWTYPE;
  v_kebele public.kebeles%ROWTYPE;
  v_item jsonb;
  v_prod public.products%ROWTYPE;
  v_qty integer;
  v_farmer_id uuid;
  v_subtotal numeric(12, 2) := 0;
  v_total numeric(12, 2) := 0;
  v_order public.orders%ROWTYPE;
  v_code char(6);
  v_order_num text;
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_customer_id;
  IF NOT FOUND OR v_profile.role <> 'customer' OR v_profile.approval_status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved customer accounts can place orders';
  END IF;

  IF p_payment_method NOT IN ('chapa', 'telebirr', 'ebirr', 'cbe_birr', 'wallet', 'cod') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_payment_method;
  END IF;

  SELECT * INTO v_existing
  FROM public.orders
  WHERE customer_id = v_customer_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  SELECT * INTO v_kebele FROM public.kebeles WHERE id = p_kebele_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected Chiro kebele is not active';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart cannot be empty';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::integer;
    IF v_qty IS NULL OR v_qty < 1 THEN
      RAISE EXCEPTION 'Invalid item quantity';
    END IF;
    SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'product_id')::uuid AND is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product is unavailable or inactive';
    END IF;
    IF v_prod.stock_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %)', v_prod.name, v_prod.stock_qty;
    END IF;
    IF v_farmer_id IS NULL THEN
      v_farmer_id := v_prod.farmer_id;
    ELSIF v_farmer_id <> v_prod.farmer_id THEN
      RAISE EXCEPTION 'One order can contain products from one farmer only';
    END IF;
    v_subtotal := v_subtotal + round(v_prod.price * v_qty, 2);
  END LOOP;

  IF v_farmer_id = v_customer_id THEN
    RAISE EXCEPTION 'You cannot order your own farm products';
  END IF;

  v_total := round(v_subtotal + v_kebele.delivery_fee, 2);
  v_code := lpad((floor(random() * 900000) + 100000)::integer::text, 6, '0');
  v_order_num := public.generate_order_number();

  INSERT INTO public.orders (
    order_number, customer_id, farmer_id, kebele_id, delivery_address, customer_phone,
    status, payment_method, payment_status, subtotal, delivery_fee, total_amount,
    delivery_code, idempotency_key, notes
  )
  VALUES (
    v_order_num, v_customer_id, v_farmer_id, p_kebele_id, trim(p_delivery_address), trim(p_customer_phone),
    'pending', p_payment_method, 'unpaid', v_subtotal, v_kebele.delivery_fee, v_total,
    v_code, p_idempotency_key, NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::integer;
    SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'product_id')::uuid;
    INSERT INTO public.order_items (order_id, product_id, product_name, unit, unit_price, quantity, line_total)
    VALUES (v_order.id, v_prod.id, v_prod.name, v_prod.unit, v_prod.price, v_qty, round(v_prod.price * v_qty, 2));
  END LOOP;

  IF p_payment_method = 'wallet' THEN
    PERFORM public.record_wallet_entry(
      v_customer_id, v_order.id, 'debit', v_total,
      'WAL-' || p_idempotency_key, 'Wallet payment for order ' || v_order.order_number
    );
    INSERT INTO public.payments (order_id, user_id, provider, tx_ref, amount, currency, status, verified_at)
    VALUES (v_order.id, v_customer_id, 'wallet', 'WAL-' || p_idempotency_key, v_total, 'ETB', 'success', now());
    UPDATE public.orders SET payment_status = 'paid' WHERE id = v_order.id RETURNING * INTO v_order;
  END IF;

  DELETE FROM public.carts WHERE customer_id = v_customer_id;

  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
  VALUES
    (v_farmer_id, 'New order received', 'Order ' || v_order.order_number || ' awaiting confirmation.', 'order', v_order.id),
    (v_customer_id, 'Order placed', 'Order ' || v_order.order_number || ' submitted (' || to_char(v_total, 'FM999999990.00') || ' ETB).', 'order', v_order.id);

  RETURN v_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_mobile_payment_rpc(
  p_order_id uuid,
  p_provider text,
  p_phone_number text,
  p_ussd_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_tx_ref text;
  v_payment public.payments%ROWTYPE;
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_provider NOT IN ('chapa', 'telebirr', 'ebirr', 'cbe_birr') THEN
    RAISE EXCEPTION 'Unsupported mobile payment provider';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id AND customer_id = v_customer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('order', to_jsonb(v_order), 'already_paid', true);
  END IF;

  v_tx_ref := upper(p_provider) || '-' || v_order.order_number || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  INSERT INTO public.payments (
    order_id, user_id, provider, tx_ref, provider_ref, amount, currency, status, verified_at, raw_response
  )
  VALUES (
    v_order.id, v_customer_id, p_provider, v_tx_ref,
    COALESCE(p_ussd_code, upper(p_provider) || '-SANDBOX'),
    v_order.total_amount, 'ETB', 'success', now(),
    jsonb_build_object('channel', p_provider, 'phone', p_phone_number, 'ussd_code', p_ussd_code, 'mode', 'sandbox')
  )
  RETURNING * INTO v_payment;

  UPDATE public.orders
  SET payment_method = p_provider, payment_status = 'paid'
  WHERE id = v_order.id
  RETURNING * INTO v_order;


  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
  VALUES (
    v_customer_id,
    'Payment confirmed',
    'Paid ' || to_char(v_order.total_amount, 'FM999999990.00') || ' ETB via ' || upper(p_provider) || ' (' || v_tx_ref || ').',
    'payment',
    v_order.id
  );

  RETURN jsonb_build_object('order', to_jsonb(v_order), 'payment', to_jsonb(v_payment), 'tx_ref', v_tx_ref);
END;
$$;

REVOKE ALL ON FUNCTION public.place_customer_order_rpc(uuid, text, text, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_customer_order_rpc(uuid, text, text, text, text, text, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.complete_mobile_payment_rpc(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_mobile_payment_rpc(uuid, text, text, text) TO authenticated, service_role;

-- 9. Delivery Assignment, Rider Actions, Farmer/Customer Workflow & Wallet RPCs
CREATE OR REPLACE FUNCTION public.assign_driver_rpc(p_order_id uuid, p_driver_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_driver public.profiles%ROWTYPE;
  v_delivery public.deliveries%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_admin(v_admin_id) THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF v_order.status NOT IN ('confirmed', 'preparing') THEN
    RAISE EXCEPTION 'Only confirmed or preparing orders can be assigned';
  END IF;
  IF v_order.payment_method <> 'cod' AND v_order.payment_status <> 'paid' THEN
    RAISE EXCEPTION 'Prepaid payment must succeed before assigning a driver';
  END IF;

  SELECT * INTO v_driver FROM public.profiles WHERE id = p_driver_id;
  IF NOT FOUND OR v_driver.role <> 'delivery' OR v_driver.approval_status <> 'approved' THEN
    RAISE EXCEPTION 'Selected driver is not an approved delivery account';
  END IF;

  INSERT INTO public.deliveries (order_id, driver_id, assigned_by, status, driver_earning)
  VALUES (v_order.id, v_driver.id, v_admin_id, 'assigned', v_order.delivery_fee)
  RETURNING * INTO v_delivery;

  UPDATE public.orders SET status = 'assigned' WHERE id = v_order.id RETURNING * INTO v_order;


  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
  VALUES
    (v_driver.id, 'New delivery assigned', 'Order ' || v_order.order_number || ' assigned (' || v_order.delivery_address || ').', 'delivery', v_order.id),
    (v_order.customer_id, 'Driver assigned', v_driver.full_name || ' will deliver order ' || v_order.order_number || '.', 'delivery', v_order.id);

  RETURN jsonb_build_object('delivery', to_jsonb(v_delivery), 'order', to_jsonb(v_order));
END;
$$;

CREATE OR REPLACE FUNCTION public.driver_delivery_action_rpc(
  p_action text,
  p_order_id uuid,
  p_delivery_code text DEFAULT NULL,
  p_failure_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_driver_id uuid := auth.uid();
  v_delivery public.deliveries%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_driver_id IS NULL OR NOT public.is_approved_role(v_driver_id, 'delivery') THEN
    RAISE EXCEPTION 'Approved delivery account required';
  END IF;

  SELECT * INTO v_delivery FROM public.deliveries WHERE order_id = p_order_id;
  IF NOT FOUND OR v_delivery.driver_id <> v_driver_id THEN
    RAISE EXCEPTION 'Delivery assignment not found';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  IF p_action = 'pickup' THEN
    IF v_delivery.status <> 'assigned' THEN RAISE EXCEPTION 'Order must be assigned first'; END IF;
    UPDATE public.orders SET status = 'picked_up' WHERE id = v_order.id RETURNING * INTO v_order;
    UPDATE public.deliveries SET status = 'picked_up', picked_up_at = v_now WHERE id = v_delivery.id RETURNING * INTO v_delivery;

  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
    VALUES (v_order.customer_id, 'Order picked up', 'Order ' || v_order.order_number || ' has been picked up.', 'delivery', v_order.id);
  ELSIF p_action = 'out_for_delivery' THEN
    UPDATE public.orders SET status = 'out_for_delivery' WHERE id = v_order.id RETURNING * INTO v_order;

  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
    VALUES (v_order.customer_id, 'Out for delivery', 'Order ' || v_order.order_number || ' is on the way! Keep your 6-digit code ready.', 'delivery', v_order.id);
  ELSIF p_action = 'deliver' THEN
    IF v_order.status NOT IN ('picked_up', 'out_for_delivery') THEN
      RAISE EXCEPTION 'Order must be picked up before completing delivery';
    END IF;
    IF v_order.delivery_code <> trim(COALESCE(p_delivery_code, '')) THEN
      RAISE EXCEPTION 'Incorrect 6-digit delivery code';
    END IF;
    UPDATE public.orders
    SET status = 'delivered',
        delivered_at = v_now,
        payment_status = CASE WHEN payment_method = 'cod' AND payment_status = 'unpaid' THEN 'paid' ELSE payment_status END
    WHERE id = v_order.id
    RETURNING * INTO v_order;
    UPDATE public.deliveries SET status = 'delivered', delivered_at = v_now WHERE id = v_delivery.id RETURNING * INTO v_delivery;

  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
    VALUES
      (v_order.customer_id, 'Order delivered', 'Order ' || v_order.order_number || ' delivered. Thank you!', 'delivery', v_order.id),
      (v_order.farmer_id, 'Order delivered', 'Order ' || v_order.order_number || ' was delivered to the customer.', 'delivery', v_order.id);
  ELSIF p_action = 'fail' THEN
    IF char_length(trim(COALESCE(p_failure_reason, ''))) < 3 THEN
      RAISE EXCEPTION 'Failure reason is required';
    END IF;
    UPDATE public.orders SET status = 'failed' WHERE id = v_order.id RETURNING * INTO v_order;
    UPDATE public.deliveries SET status = 'failed', failed_at = v_now, failure_reason = trim(p_failure_reason) WHERE id = v_delivery.id RETURNING * INTO v_delivery;
    PERFORM public.restore_order_stock(v_order.id);
    IF v_order.payment_status = 'paid' THEN
      PERFORM public.record_wallet_entry(v_order.customer_id, v_order.id, 'refund', v_order.total_amount, 'FAIL-REFUND-' || v_order.order_number, 'Refund for failed delivery ' || v_order.order_number);
      UPDATE public.orders SET payment_status = 'refunded' WHERE id = v_order.id RETURNING * INTO v_order;
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported driver action';
  END IF;

  RETURN jsonb_build_object('delivery', to_jsonb(v_delivery), 'order', to_jsonb(v_order));
END;
$$;

CREATE OR REPLACE FUNCTION public.order_workflow_action_rpc(p_action text, p_order_id uuid, p_reason text DEFAULT NULL)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_restore boolean := false;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  IF p_action = 'farmer_confirm' THEN
    IF NOT public.is_approved_role(v_user_id, 'farmer') THEN RAISE EXCEPTION 'Approved farmer required'; END IF;
    v_order := public.confirm_order_and_reserve_stock(p_order_id, v_user_id);

  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
    VALUES (v_order.customer_id, 'Order confirmed', 'Order ' || v_order.order_number || ' confirmed by the farmer.', 'order', v_order.id);
    RETURN v_order;
  ELSIF p_action = 'farmer_preparing' THEN
    IF v_order.farmer_id <> v_user_id OR v_order.status <> 'confirmed' THEN RAISE EXCEPTION 'Cannot mark preparing'; END IF;
    UPDATE public.orders SET status = 'preparing' WHERE id = v_order.id RETURNING * INTO v_order;

  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
    VALUES (v_order.customer_id, 'Order being prepared', 'Farmer is packing order ' || v_order.order_number || '.', 'order', v_order.id);
    RETURN v_order;
  ELSIF p_action = 'farmer_reject' THEN
    IF v_order.farmer_id <> v_user_id OR v_order.status <> 'pending' THEN RAISE EXCEPTION 'Only pending orders can be rejected'; END IF;
    UPDATE public.orders SET status = 'rejected', rejection_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Rejected by farmer') WHERE id = v_order.id RETURNING * INTO v_order;
    IF v_order.payment_status = 'paid' THEN
      PERFORM public.record_wallet_entry(v_order.customer_id, v_order.id, 'refund', v_order.total_amount, 'REJ-REFUND-' || v_order.order_number, 'Refund for rejected order ' || v_order.order_number);
      UPDATE public.orders SET payment_status = 'refunded' WHERE id = v_order.id RETURNING * INTO v_order;
    END IF;

  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
    VALUES (v_order.customer_id, 'Order rejected', 'Order ' || v_order.order_number || ': ' || v_order.rejection_reason, 'order', v_order.id);
    RETURN v_order;
  ELSIF p_action = 'cancel' THEN
    IF v_order.customer_id <> v_user_id THEN RAISE EXCEPTION 'Forbidden'; END IF;
    IF v_order.status NOT IN ('pending', 'confirmed', 'preparing', 'assigned') THEN
      RAISE EXCEPTION 'Orders with status % cannot be cancelled', v_order.status;
    END IF;
    v_restore := v_order.status IN ('confirmed', 'preparing', 'assigned');
    UPDATE public.orders
    SET status = 'cancelled', cancellation_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Cancelled by customer'), cancelled_at = now()
    WHERE id = v_order.id RETURNING * INTO v_order;
    IF v_restore THEN PERFORM public.restore_order_stock(v_order.id); END IF;
    IF v_order.payment_status = 'paid' THEN
      PERFORM public.record_wallet_entry(v_order.customer_id, v_order.id, 'refund', v_order.total_amount, 'REFUND-' || v_order.order_number, 'Refund for cancelled order ' || v_order.order_number);
      UPDATE public.orders SET payment_status = 'refunded' WHERE id = v_order.id RETURNING * INTO v_order;
    END IF;

  INSERT INTO public.notifications (user_id, title, body, type, related_order_id)
    VALUES (v_order.farmer_id, 'Order cancelled', 'Order ' || v_order.order_number || ' was cancelled by customer.', 'order', v_order.id);
    RETURN v_order;
  ELSE
    RAISE EXCEPTION 'Unsupported order workflow action';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.wallet_action_rpc(
  p_action text,
  p_amount numeric DEFAULT NULL,
  p_order_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_entry public.wallet_entries%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_tx_ref text;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_action = 'wallet_topup' THEN
    IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 10000 THEN
      RAISE EXCEPTION 'Top-up amount must be between 1 and 10,000 ETB';
    END IF;
    v_tx_ref := 'TOPUP-' || COALESCE(NULLIF(p_idempotency_key, ''), gen_random_uuid()::text);
    v_entry := public.record_wallet_entry(v_user_id, NULL, 'topup', p_amount, v_tx_ref, 'Test-mode wallet top-up');
    RETURN jsonb_build_object('entry', to_jsonb(v_entry), 'balance', v_entry.balance_after);
  ELSIF p_action = 'wallet_pay' THEN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id AND customer_id = v_user_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
    IF v_order.payment_status = 'paid' THEN RETURN jsonb_build_object('order', to_jsonb(v_order)); END IF;
    v_tx_ref := 'WAL-' || COALESCE(NULLIF(p_idempotency_key, ''), gen_random_uuid()::text);
    v_entry := public.record_wallet_entry(v_user_id, v_order.id, 'debit', v_order.total_amount, v_tx_ref, 'Wallet payment for order ' || v_order.order_number);
    INSERT INTO public.payments (order_id, user_id, provider, tx_ref, amount, currency, status, verified_at)
    VALUES (v_order.id, v_user_id, 'wallet', v_tx_ref, v_order.total_amount, 'ETB', 'success', now());
    UPDATE public.orders SET payment_status = 'paid' WHERE id = v_order.id RETURNING * INTO v_order;
    RETURN jsonb_build_object('order', to_jsonb(v_order), 'wallet_entry', to_jsonb(v_entry));
  ELSE
    RAISE EXCEPTION 'Unsupported wallet action';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_driver_rpc(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_driver_rpc(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.driver_delivery_action_rpc(text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_delivery_action_rpc(text, uuid, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.order_workflow_action_rpc(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_workflow_action_rpc(text, uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.wallet_action_rpc(text, numeric, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_action_rpc(text, numeric, uuid, text) TO authenticated, service_role;
