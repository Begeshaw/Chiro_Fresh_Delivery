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
