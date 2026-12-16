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
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    END IF;
  END IF;
END $$;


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


-- ============================================================================
-- Migration 0003: Row Level Security (RLS) Policies & RPC Permissions
-- Every table has RLS enabled and explicit role-based access rules.
-- ============================================================================

-- Ensure Supabase roles have schema & table privileges alongside RLS policies
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT ON public.kebeles, public.categories, public.products, public.feedback TO anon, authenticated;
GRANT SELECT, UPDATE ON public.profiles, public.notifications TO authenticated;
GRANT SELECT ON public.orders, public.order_items, public.payments, public.wallet_entries, public.deliveries, public.settlements TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.products, public.favorites TO authenticated;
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

-- 5. Orders (mutations go through server service_role so business rules always run)
CREATE POLICY "orders_read_participant_or_admin" ON public.orders
  FOR SELECT USING (
    customer_id = auth.uid()
    OR farmer_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.deliveries d
      WHERE d.order_id = orders.id AND d.driver_id = auth.uid()
    )
    OR public.is_admin(auth.uid())
  );

-- 6. Order Items
CREATE POLICY "order_items_read_participant_or_admin" ON public.order_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND (
          o.customer_id = auth.uid()
          OR o.farmer_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.deliveries d
            WHERE d.order_id = o.id AND d.driver_id = auth.uid()
          )
          OR public.is_admin(auth.uid())
        )
    )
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
    OR public.is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = deliveries.order_id
        AND (o.customer_id = auth.uid() OR o.farmer_id = auth.uid())
    )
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
-- [SAMPLE DATA] Chiro Fresh Delivery â€” Development & Demo Seed Data
-- WARNING: All rows below are SAMPLE DATA for testing and university defense
-- demonstrations only. Review and replace with real Chiro City data before
-- production launch.
-- ============================================================================

-- 1. Sample Chiro City Kebeles & Delivery Fees (ETB)
INSERT INTO public.kebeles (id, name, name_om, name_am, delivery_fee, is_active)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'Kebele 01 (Chiro Center)', 'Ganda 01 (Wiirtuu Ciroo)', 'á‰€á‰ áˆŒ 01 (áŒ­áˆ® áˆ˜áˆƒáˆ)', 25.00, true),
  ('11111111-1111-4111-8111-111111111102', 'Kebele 02 (Oda Bultum Area)', 'Ganda 02 (Naannoo Odaa Bultum)', 'á‰€á‰ áˆŒ 02 (áŠ¦á‹³ á‰¡áˆá‰±áˆ áŠ áŠ«á‰£á‰¢)', 30.00, true),
  ('11111111-1111-4111-8111-111111111103', 'Kebele 03 (Meda Kelay)', 'Ganda 03 (Meedaa Keelay)', 'á‰€á‰ áˆŒ 03 (áˆœá‹³ á‰€áˆ‹á‹­)', 35.00, true),
  ('11111111-1111-4111-8111-111111111104', 'Kebele 04 (Arada)', 'Ganda 04 (Aradaa)', 'á‰€á‰ áˆŒ 04 (áŠ áˆ«á‹³)', 25.00, true),
  ('11111111-1111-4111-8111-111111111105', 'Kebele 05 (Burqa Tirtira)', 'Ganda 05 (Burqaa Tirtiraa)', 'á‰€á‰ áˆŒ 05 (á‰¡áˆ­á‰ƒ á‰µáˆ­á‰²áˆ«)', 40.00, true)
ON CONFLICT (name) DO NOTHING;

-- 2. Sample Produce Categories
INSERT INTO public.categories (id, name, name_om, name_am, slug, is_active)
VALUES
  ('22222222-2222-4222-8222-222222222201', 'Vegetables', 'Kuduraalee', 'áŠ á‰µáŠ­áˆá‰¶á‰½', 'vegetables', true),
  ('22222222-2222-4222-8222-222222222202', 'Fruits', 'Fuduraalee', 'ááˆ«ááˆ¬á‹Žá‰½', 'fruits', true),
  ('22222222-2222-4222-8222-222222222203', 'Grains & Pulses', 'Midhaan fi Shumburaa', 'áŠ¥áˆ…áˆ áŠ¥áŠ“ áŒ¥áˆ«áŒ¥áˆ¬', 'grains-pulses', true),
  ('22222222-2222-4222-8222-222222222204', 'Herbs & Spices', 'Baala Urgooftuu fi Mi''eessituu', 'á‰…áˆ˜áˆ› á‰…áˆ˜áˆ', 'herbs-spices', true),
  ('22222222-2222-4222-8222-222222222205', 'Dairy & Eggs', 'Aannan fi Hanqaaquu', 'á‹ˆá‰°á‰µ áŠ¥áŠ“ áŠ¥áŠ•á‰áˆ‹áˆ', 'dairy-eggs', true)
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
  -- Ensure pgcrypto functions (crypt, gen_salt) resolve whether installed in public or extensions schema
  SET LOCAL search_path = public, extensions, auth;

  -- Create sample auth.users rows if they do not already exist
  -- Empty strings on token columns keep Supabase GoTrue signInWithPassword compatible
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, confirmation_token, recovery_token,
    email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (
      v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'admin.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Sample Chiro Admin","phone":"+251900000001"}'::jsonb, now(), now()
    ),
    (
      v_farmer1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'farmer1.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Abebe Tadesse (Sample Farmer)","phone":"+251900000002","role":"farmer"}'::jsonb, now(), now()
    ),
    (
      v_farmer2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'farmer2.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Chaltu Gemechu (Sample Farmer)","phone":"+251900000003","role":"farmer"}'::jsonb, now(), now()
    ),
    (
      v_driver1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'driver1.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Dawit Bekele (Sample Rider)","phone":"+251900000004","role":"delivery"}'::jsonb, now(), now()
    ),
    (
      v_customer1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'customer1.sample@chirofresh.local', crypt('SamplePass123!', gen_salt('bf')),
      now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb,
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

