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
