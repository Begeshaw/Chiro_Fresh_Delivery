-- ============================================================================
-- Chiro Fresh Delivery — Initial Chiro City Zones & Produce Categories
-- ============================================================================

-- 1. Chiro City Kebeles & Delivery Fees (ETB)
INSERT INTO public.kebeles (id, name, name_om, name_am, delivery_fee, is_active)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'Kebele 01 (Chiro Center)', 'Ganda 01 (Wiirtuu Ciroo)', 'ቀበሌ 01 (ጭሮ መሃል)', 25.00, true),
  ('11111111-1111-4111-8111-111111111102', 'Kebele 02 (Oda Bultum Area)', 'Ganda 02 (Naannoo Odaa Bultum)', 'ቀበሌ 02 (ኦዳ ቡልቱም አካባቢ)', 30.00, true),
  ('11111111-1111-4111-8111-111111111103', 'Kebele 03 (Meda Kelay)', 'Ganda 03 (Meedaa Keelay)', 'ቀበሌ 03 (ሜዳ ቀላይ)', 35.00, true),
  ('11111111-1111-4111-8111-111111111104', 'Kebele 04 (Arada)', 'Ganda 04 (Aradaa)', 'ቀበሌ 04 (አራዳ)', 25.00, true),
  ('11111111-1111-4111-8111-111111111105', 'Kebele 05 (Burqa Tirtira)', 'Ganda 05 (Burqaa Tirtiraa)', 'ቀበሌ 05 (ቡርቃ ትርቲራ)', 40.00, true)
ON CONFLICT (name) DO NOTHING;

-- 2. Produce Categories
INSERT INTO public.categories (id, name, name_om, name_am, slug, is_active)
VALUES
  ('22222222-2222-4222-8222-222222222201', 'Vegetables', 'Kuduraalee', 'አትክልቶች', 'vegetables', true),
  ('22222222-2222-4222-8222-222222222202', 'Fruits', 'Fuduraalee', 'ፍራፍሬዎች', 'fruits', true),
  ('22222222-2222-4222-8222-222222222203', 'Grains & Pulses', 'Midhaan fi Shumburaa', 'እህል እና ጥራጥሬ', 'grains-pulses', true),
  ('22222222-2222-4222-8222-222222222204', 'Herbs & Spices', 'Baala Urgooftuu fi Mi''eessituu', 'ቅመማ ቅመም', 'herbs-spices', true),
  ('22222222-2222-4222-8222-222222222205', 'Dairy & Eggs', 'Aannan fi Hanqaaquu', 'ወተት እና እንቁላል', 'dairy-eggs', true)
ON CONFLICT (slug) DO NOTHING;
