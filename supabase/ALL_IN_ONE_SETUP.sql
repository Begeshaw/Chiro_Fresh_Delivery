-- ============================================================================
-- Migration 0001: Initial Schema for Chiro Fresh Delivery
-- Tables: kebeles, categories, profiles, products, orders, order_items,
--         payments, wallet_entries, deliveries, settlements, feedback,
--         favorites, notifications, audit_logs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Kebeles (Chiro City administrative neighborhoods & delivery fees)
CREATE TABLE public.kebeles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2),
  name_om text,
  name_am text,
  delivery_fee numeric(10, 2) NOT NULL CHECK (delivery_fee >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Categories (Fresh produce categories)
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2),
  name_om text,
  name_am text,
  slug text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Profiles (Extends auth.users with role & approval status)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  phone text,
  role text NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'farmer', 'delivery', 'admin')),
  approval_status text NOT NULL DEFAULT 'approved'
    CHECK (approval_status IN ('pending', 'approved', 'suspended')),
  kebele_id uuid REFERENCES public.kebeles(id) ON DELETE SET NULL,
  farm_name text,
  farm_location text,
  vehicle_type text,
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Products (Fresh farm listings owned by approved farmers)
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  description text,
  unit text NOT NULL CHECK (unit IN ('kg', 'gram', 'liter', 'bunch', 'piece', 'quintal', 'crate')),
  price numeric(10, 2) NOT NULL CHECK (price > 0),
  stock_qty integer NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  harvest_date date NOT NULL DEFAULT CURRENT_DATE,
  image_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Orders (Single-farmer orders with server-calculated totals)
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  farmer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  kebele_id uuid NOT NULL REFERENCES public.kebeles(id) ON DELETE RESTRICT,
  delivery_address text NOT NULL CHECK (char_length(trim(delivery_address)) >= 3),
  customer_phone text NOT NULL CHECK (char_length(trim(customer_phone)) >= 9),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending', 'confirmed', 'assigned', 'picked_up',
      'delivered', 'rejected', 'cancelled', 'failed'
    )),
  payment_method text NOT NULL CHECK (payment_method IN ('chapa', 'wallet', 'cod')),
  payment_status text NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'paid', 'refunded', 'failed')),
  subtotal numeric(12, 2) NOT NULL CHECK (subtotal >= 0),
  delivery_fee numeric(10, 2) NOT NULL CHECK (delivery_fee >= 0),
  total_amount numeric(12, 2) NOT NULL
    CHECK (total_amount >= 0 AND total_amount = subtotal + delivery_fee),
  delivery_code char(6) NOT NULL CHECK (delivery_code ~ '^[0-9]{6}$'),
  idempotency_key text NOT NULL UNIQUE,
  notes text,
  rejection_reason text,
  cancellation_reason text,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_customer_not_farmer CHECK (customer_id <> farmer_id)
);

-- 6. Order Items (Snapshots unit price at order creation time)
CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name text NOT NULL,
  unit text NOT NULL,
  unit_price numeric(10, 2) NOT NULL CHECK (unit_price > 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  line_total numeric(12, 2) NOT NULL CHECK (line_total = unit_price * quantity),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_items_unique_product UNIQUE (order_id, product_id)
);

-- 7. Payments (Chapa test mode, wallet, and COD payment records)
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('chapa', 'wallet', 'cod')),
  tx_ref text NOT NULL UNIQUE,
  provider_ref text,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'ETB' CHECK (currency = 'ETB'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'success', 'failed', 'refunded')),
  checkout_url text,
  verified_at timestamptz,
  raw_response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Wallet Entries (Append-only test wallet ledger, balance never negative)
CREATE TABLE public.wallet_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE RESTRICT,
  entry_type text NOT NULL CHECK (entry_type IN ('topup', 'debit', 'refund', 'credit')),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  signed_amount numeric(12, 2) NOT NULL,
  balance_after numeric(12, 2) NOT NULL CHECK (balance_after >= 0),
  tx_ref text NOT NULL UNIQUE,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallet_signed_amount_matches_type CHECK (
    (entry_type = 'debit' AND signed_amount = -amount) OR
    (entry_type IN ('topup', 'refund', 'credit') AND signed_amount = amount)
  )
);

-- 9. Deliveries (Assigned driver tracking per order)
CREATE TABLE public.deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  driver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned', 'picked_up', 'delivered', 'failed', 'cancelled')),
  driver_earning numeric(10, 2) NOT NULL DEFAULT 0 CHECK (driver_earning >= 0),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  picked_up_at timestamptz,
  delivered_at timestamptz,
  failed_at timestamptz,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 10. Settlements (Farmer sales payouts tracked by admin)
CREATE TABLE public.settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  period_start date NOT NULL,
  period_end date NOT NULL,
  gross_amount numeric(12, 2) NOT NULL CHECK (gross_amount >= 0),
  platform_fee numeric(12, 2) NOT NULL DEFAULT 0 CHECK (platform_fee >= 0),
  net_amount numeric(12, 2) NOT NULL
    CHECK (net_amount >= 0 AND net_amount = gross_amount - platform_fee),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  reference_note text,
  paid_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT settlements_valid_period CHECK (period_end >= period_start)
);

-- 11. Feedback (One customer rating per delivered order)
CREATE TABLE public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  farmer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 12. Favorites (Customer saved products)
CREATE TABLE public.favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT favorites_unique_pair UNIQUE (customer_id, product_id)
);

-- 13. Notifications (In-app real-time alerts)
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  type text NOT NULL DEFAULT 'order'
    CHECK (type IN ('order', 'payment', 'delivery', 'account', 'stock', 'system')),
  related_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 14. Audit Logs (Security & administrative actions trail)
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Performance Indexes
-- ============================================================================
CREATE INDEX idx_profiles_role_status ON public.profiles(role, approval_status);
CREATE INDEX idx_products_farmer ON public.products(farmer_id);
CREATE INDEX idx_products_category ON public.products(category_id);
CREATE INDEX idx_products_active_stock ON public.products(is_active, stock_qty, harvest_date DESC);
CREATE INDEX idx_orders_customer ON public.orders(customer_id, created_at DESC);
CREATE INDEX idx_orders_farmer ON public.orders(farmer_id, status, created_at DESC);
CREATE INDEX idx_orders_status ON public.orders(status, created_at DESC);
CREATE INDEX idx_order_items_order ON public.order_items(order_id);
CREATE INDEX idx_payments_order ON public.payments(order_id);
CREATE INDEX idx_wallet_entries_user_time ON public.wallet_entries(user_id, created_at DESC);
CREATE INDEX idx_deliveries_driver_status ON public.deliveries(driver_id, status);
CREATE INDEX idx_settlements_farmer ON public.settlements(farmer_id, status);
CREATE INDEX idx_feedback_farmer ON public.feedback(farmer_id, created_at DESC);
CREATE INDEX idx_favorites_customer ON public.favorites(customer_id);
CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id, created_at DESC);

-- Enable Supabase Realtime on notifications and orders when publication exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;
END $$;


-- ============================================================================

-- ============================================================================
-- Migration 0002: Business Rules, Triggers, and Atomic PostgreSQL Functions
-- ============================================================================

-- 1. Generic updated_at timestamp trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_kebeles_updated_at
  BEFORE UPDATE ON public.kebeles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_deliveries_updated_at
  BEFORE UPDATE ON public.deliveries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_settlements_updated_at
  BEFORE UPDATE ON public.settlements FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Role helper functions (SECURITY DEFINER avoids infinite recursion in RLS)
CREATE OR REPLACE FUNCTION public.is_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_user_id
      AND role = 'admin'
      AND approval_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_approved_role(p_user_id uuid, p_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_user_id
      AND role = p_role
      AND approval_status = 'approved'
  );
$$;

-- 3. Auto-create profile on signup; never allow self-registering as admin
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
BEGIN
  v_requested_role := COALESCE(NEW.raw_user_meta_data->>'role', 'customer');

  IF v_requested_role IN ('farmer', 'delivery') THEN
    v_role := v_requested_role;
    v_approval := 'pending';
  ELSE
    -- Any other value (including 'admin') falls back to customer
    v_role := 'customer';
    v_approval := 'approved';
  END IF;

  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(COALESCE(NEW.email, 'User'), '@', 1)
  );

  INSERT INTO public.profiles (id, full_name, phone, role, approval_status)
  VALUES (
    NEW.id,
    v_full_name,
    NEW.raw_user_meta_data->>'phone',
    v_role,
    v_approval
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 4. Prevent users from promoting themselves to admin or approving themselves
CREATE OR REPLACE FUNCTION public.guard_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Block browser/API users (anon/authenticated) from changing role or approval_status unless they are an approved admin
  IF COALESCE(auth.role(), '') IN ('anon', 'authenticated')
     AND NOT public.is_admin(auth.uid()) THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Forbidden: you cannot change your own role';
    END IF;
    IF NEW.approval_status IS DISTINCT FROM OLD.approval_status THEN
      RAISE EXCEPTION 'Forbidden: you cannot change your own approval status';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_guard_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privilege_escalation();

-- 5. Enforce single-farmer rule on order_items (Business Rule 1)
CREATE OR REPLACE FUNCTION public.enforce_single_farmer_order_item()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_order_farmer uuid;
  v_product_farmer uuid;
BEGIN
  SELECT farmer_id INTO v_order_farmer FROM public.orders WHERE id = NEW.order_id;
  SELECT farmer_id INTO v_product_farmer FROM public.products WHERE id = NEW.product_id;

  IF v_order_farmer IS NULL OR v_product_farmer IS NULL THEN
    RAISE EXCEPTION 'Order or product not found';
  END IF;

  IF v_order_farmer <> v_product_farmer THEN
    RAISE EXCEPTION 'Business rule violation: an order can contain products from one farmer only';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_order_items_single_farmer
  BEFORE INSERT OR UPDATE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_single_farmer_order_item();

-- 6. Enforce order status flow & payment-before-assignment (Business Rules 5 & 6)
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
      v_valid := NEW.status IN ('assigned', 'cancelled');
    WHEN 'assigned' THEN
      v_valid := NEW.status IN ('picked_up', 'cancelled', 'failed');
    WHEN 'picked_up' THEN
      v_valid := NEW.status IN ('delivered', 'failed');
    ELSE
      -- Terminal states: delivered, rejected, cancelled, failed
      v_valid := false;
  END CASE;

  IF NOT v_valid THEN
    RAISE EXCEPTION 'Invalid order status transition: % -> %', OLD.status, NEW.status;
  END IF;

  IF NEW.status = 'assigned'
     AND NEW.payment_method IN ('chapa', 'wallet')
     AND NEW.payment_status <> 'paid' THEN
    RAISE EXCEPTION 'Cannot assign delivery before online or wallet payment succeeds';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_orders_status_transition
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_order_status_transition();

-- 7. Append-only wallet ledger (Business Rule 8)
CREATE OR REPLACE FUNCTION public.prevent_wallet_entry_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Wallet ledger is append-only; entries cannot be modified or deleted';
END;
$$;

CREATE TRIGGER trg_wallet_append_only
  BEFORE UPDATE OR DELETE ON public.wallet_entries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_wallet_entry_mutation();

-- 8. Atomic stock check & reservation on farmer confirmation (Business Rule 3)
CREATE OR REPLACE FUNCTION public.confirm_order_and_reserve_stock(
  p_order_id uuid,
  p_farmer_id uuid
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_item RECORD;
  v_available integer;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.farmer_id <> p_farmer_id THEN
    RAISE EXCEPTION 'Forbidden: order belongs to another farmer';
  END IF;

  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending orders can be confirmed (current status: %)', v_order.status;
  END IF;

  -- Lock product rows in deterministic order to avoid deadlocks
  FOR v_item IN
    SELECT oi.product_id, oi.quantity, oi.product_name
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
    ORDER BY oi.product_id
  LOOP
    SELECT stock_qty INTO v_available
    FROM public.products
    WHERE id = v_item.product_id AND is_active = true
    FOR UPDATE;

    IF v_available IS NULL THEN
      RAISE EXCEPTION 'Product % is no longer active', v_item.product_name;
    END IF;

    IF v_available < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %)',
        v_item.product_name, v_available, v_item.quantity;
    END IF;

    UPDATE public.products
    SET stock_qty = stock_qty - v_item.quantity
    WHERE id = v_item.product_id;
  END LOOP;

  UPDATE public.orders
  SET status = 'confirmed',
      confirmed_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 9. Atomic stock restoration when a confirmed/assigned/picked_up order cancels or fails (Rule 4)
CREATE OR REPLACE FUNCTION public.restore_order_stock(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item RECORD;
BEGIN
  FOR v_item IN
    SELECT oi.product_id, oi.quantity
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
    ORDER BY oi.product_id
  LOOP
    UPDATE public.products
    SET stock_qty = stock_qty + v_item.quantity
    WHERE id = v_item.product_id;
  END LOOP;
END;
$$;

-- 10. Atomic append-only wallet entry with non-negative balance check (Business Rule 8)
CREATE OR REPLACE FUNCTION public.record_wallet_entry(
  p_user_id uuid,
  p_order_id uuid,
  p_entry_type text,
  p_amount numeric,
  p_tx_ref text,
  p_description text
)
RETURNS public.wallet_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.wallet_entries;
  v_current_balance numeric(12, 2);
  v_signed numeric(12, 2);
  v_new_balance numeric(12, 2);
  v_created public.wallet_entries;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Wallet amount must be greater than zero';
  END IF;

  -- Serialize wallet operations per user
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));

  -- Idempotency check by tx_ref
  SELECT * INTO v_existing FROM public.wallet_entries WHERE tx_ref = p_tx_ref;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  SELECT COALESCE(
    (
      SELECT balance_after
      FROM public.wallet_entries
      WHERE user_id = p_user_id
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    ),
    0
  ) INTO v_current_balance;

  IF p_entry_type = 'debit' THEN
    v_signed := -p_amount;
  ELSIF p_entry_type IN ('topup', 'refund', 'credit') THEN
    v_signed := p_amount;
  ELSE
    RAISE EXCEPTION 'Invalid wallet entry type: %', p_entry_type;
  END IF;

  v_new_balance := v_current_balance + v_signed;
  IF v_new_balance < 0 THEN
    RAISE EXCEPTION 'Insufficient wallet balance (available: %, required: %)',
      v_current_balance, p_amount;
  END IF;

  INSERT INTO public.wallet_entries (
    user_id, order_id, entry_type, amount, signed_amount, balance_after, tx_ref, description
  )
  VALUES (
    p_user_id, p_order_id, p_entry_type, p_amount, v_signed, v_new_balance, p_tx_ref, p_description
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

-- 11. Unique Chiro order number generator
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


-- ============================================================================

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


-- ============================================================================

-- ============================================================================
-- Migration 0004: Supabase Storage Bucket & Policies for Product Images
-- Enforces JPG, PNG, WebP only and 2 MB maximum file size.
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  2097152, -- 2 MB in bytes
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read access for product catalog images
CREATE POLICY "product_images_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'product-images');

-- Approved farmers can upload inside their own user-id folder (<uid>/filename)
CREATE POLICY "product_images_farmer_upload" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'product-images'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_approved_role(auth.uid(), 'farmer')
  );

-- Approved farmers can update/delete only their own uploaded images
CREATE POLICY "product_images_farmer_update_own" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_approved_role(auth.uid(), 'farmer')
  );

CREATE POLICY "product_images_farmer_delete_own" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_approved_role(auth.uid(), 'farmer')
  );


-- ============================================================================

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


-- ============================================================================

-- ============================================================================
-- [SAMPLE DATA] Chiro Fresh Delivery — Development & Demo Seed Data
-- WARNING: All rows below are SAMPLE DATA for testing and university defense
-- demonstrations only. Review and replace with real Chiro City data before
-- production launch.
-- ============================================================================

-- 1. Sample Chiro City Kebeles & Delivery Fees (ETB)
INSERT INTO public.kebeles (id, name, name_om, name_am, delivery_fee, is_active)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'Kebele 01 (Chiro Center)', 'Ganda 01 (Wiirtuu Ciroo)', 'ቀበሌ 01 (ጭሮ መሃል)', 25.00, true),
  ('11111111-1111-4111-8111-111111111102', 'Kebele 02 (Oda Bultum Area)', 'Ganda 02 (Naannoo Odaa Bultum)', 'ቀበሌ 02 (ኦዳ ቡልቱም አካባቢ)', 30.00, true),
  ('11111111-1111-4111-8111-111111111103', 'Kebele 03 (Meda Kelay)', 'Ganda 03 (Meedaa Keelay)', 'ቀበሌ 03 (ሜዳ ቀላይ)', 35.00, true),
  ('11111111-1111-4111-8111-111111111104', 'Kebele 04 (Arada)', 'Ganda 04 (Aradaa)', 'ቀበሌ 04 (አራዳ)', 25.00, true),
  ('11111111-1111-4111-8111-111111111105', 'Kebele 05 (Burqa Tirtira)', 'Ganda 05 (Burqaa Tirtiraa)', 'ቀበሌ 05 (ቡርቃ ትርቲራ)', 40.00, true)
ON CONFLICT (name) DO NOTHING;

-- 2. Sample Produce Categories
INSERT INTO public.categories (id, name, name_om, name_am, slug, is_active)
VALUES
  ('22222222-2222-4222-8222-222222222201', 'Vegetables', 'Kuduraalee', 'አትክልቶች', 'vegetables', true),
  ('22222222-2222-4222-8222-222222222202', 'Fruits', 'Fuduraalee', 'ፍራፍሬዎች', 'fruits', true),
  ('22222222-2222-4222-8222-222222222203', 'Grains & Pulses', 'Midhaan fi Shumburaa', 'እህል እና ጥራጥሬ', 'grains-pulses', true),
  ('22222222-2222-4222-8222-222222222204', 'Herbs & Spices', 'Baala Urgooftuu fi Mi''eessituu', 'ቅመማ ቅመም', 'herbs-spices', true),
  ('22222222-2222-4222-8222-222222222205', 'Dairy & Eggs', 'Aannan fi Hanqaaquu', 'ወተት እና እንቁላል', 'dairy-eggs', true)
ON CONFLICT (slug) DO NOTHING;

-- 3. [SAMPLE DATA] Sample Users (Admin, Approved Farmers, Driver, Customer) & Products
-- Demo password for all sample accounts below: SamplePass123!
DO $$
DECLARE
  v_admin_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  v_farmer1_id uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  v_farmer2_id uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  v_driver1_id uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  v_customer1_id uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
  v_kebele1 uuid := '11111111-1111-4111-8111-111111111101';
  v_kebele2 uuid := '11111111-1111-4111-8111-111111111102';
  v_cat_veg uuid := '22222222-2222-4222-8222-222222222201';
  v_cat_fruit uuid := '22222222-2222-4222-8222-222222222202';
  v_cat_herb uuid := '22222222-2222-4222-8222-222222222204';
  v_cat_dairy uuid := '22222222-2222-4222-8222-222222222205';
BEGIN
  -- Create sample auth.users rows if they do not already exist
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (
      v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'admin.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Sample Chiro Admin","phone":"+251900000001"}'::jsonb, now(), now()
    ),
    (
      v_farmer1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'farmer1.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Abebe Tadesse (Sample Farmer)","phone":"+251900000002","role":"farmer"}'::jsonb, now(), now()
    ),
    (
      v_farmer2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'farmer2.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Chaltu Gemechu (Sample Farmer)","phone":"+251900000003","role":"farmer"}'::jsonb, now(), now()
    ),
    (
      v_driver1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'driver1.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Dawit Bekele (Sample Rider)","phone":"+251900000004","role":"delivery"}'::jsonb, now(), now()
    ),
    (
      v_customer1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'customer1.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Bontu Mohammed (Sample Customer)","phone":"+251900000005","role":"customer"}'::jsonb, now(), now()
    )
  ON CONFLICT (id) DO NOTHING;

  -- Promote sample admin and approve sample farmer/driver accounts
  UPDATE public.profiles
  SET role = 'admin', approval_status = 'approved', kebele_id = v_kebele1
  WHERE id = v_admin_id;

  UPDATE public.profiles
  SET approval_status = 'approved', kebele_id = v_kebele2,
      farm_name = 'Oda Green Valley Farm [Sample]', farm_location = 'West Hararghe, Chiro Outskirts'
  WHERE id = v_farmer1_id;

  UPDATE public.profiles
  SET approval_status = 'approved', kebele_id = v_kebele1,
      farm_name = 'Burqa Harvest Co-op [Sample]', farm_location = 'Burqa Valley, Chiro'
  WHERE id = v_farmer2_id;

  UPDATE public.profiles
  SET approval_status = 'approved', kebele_id = v_kebele1,
      vehicle_type = 'Bajaj / Motorcycle', is_available = true
  WHERE id = v_driver1_id;

  UPDATE public.profiles
  SET kebele_id = v_kebele2
  WHERE id = v_customer1_id;

  -- Sample Products (Farmer 1 & Farmer 2)
  INSERT INTO public.products (
    id, farmer_id, category_id, name, description, unit, price, stock_qty, low_stock_threshold, harvest_date, is_active
  )
  VALUES
    (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', v_farmer1_id, v_cat_veg,
      'Fresh Red Tomatoes [Sample]', 'Ripe Chiro valley tomatoes picked this morning.',
      'kg', 45.00, 40, 5, CURRENT_DATE, true
    ),
    (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', v_farmer1_id, v_cat_veg,
      'Red Onions [Sample]', 'Crisp organic red onions from local irrigated plots.',
      'kg', 60.00, 30, 5, CURRENT_DATE - 1, true
    ),
    (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', v_farmer1_id, v_cat_herb,
      'Fresh Green Chili (Qarya) [Sample]', 'Aromatic green chili peppers harvested fresh.',
      'kg', 85.00, 15, 4, CURRENT_DATE, true
    ),
    (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4', v_farmer2_id, v_cat_fruit,
      'Sweet Mangoes [Sample]', 'Juicy West Hararghe mangoes, naturally ripened.',
      'kg', 70.00, 25, 5, CURRENT_DATE, true
    ),
    (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5', v_farmer2_id, v_cat_fruit,
      'Fresh Papaya [Sample]', 'Large sweet papayas ready to eat.',
      'piece', 55.00, 18, 3, CURRENT_DATE - 2, true
    ),
    (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee6', v_farmer2_id, v_cat_dairy,
      'Farm Fresh Eggs [Sample]', 'Free-range village chicken eggs.',
      'crate', 320.00, 10, 2, CURRENT_DATE, true
    )
  ON CONFLICT (id) DO NOTHING;

  -- Give the sample customer an initial test-wallet balance of 500 ETB
  PERFORM public.record_wallet_entry(
    v_customer1_id,
    NULL,
    'topup',
    500.00,
    'SAMPLE-TOPUP-0001',
    'Sample test-mode wallet starting balance'
  );
END $$;
