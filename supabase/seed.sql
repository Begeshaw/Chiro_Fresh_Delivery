-- ============================================================================
-- Chiro Fresh Delivery — Initial Chiro City Zones & Fruit/Vegetable Categories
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

-- 2. Fresh Fruit & Vegetable Categories Only
INSERT INTO public.categories (id, name, name_om, name_am, slug, is_active)
VALUES
  ('22222222-2222-4222-8222-222222222201', 'Vegetables', 'Kuduraalee', 'አትክልቶች', 'vegetables', true),
  ('22222222-2222-4222-8222-222222222202', 'Fruits', 'Fuduraalee', 'ፍራፍሬዎች', 'fruits', true),
  ('22222222-2222-4222-8222-222222222203', 'Root & Bulb Vegetables', 'Kuduraa Hiddaa fi Shunkurtaa', 'የሥር እና ሽንኩርት አትክልቶች', 'root-bulb-crops', true),
  ('22222222-2222-4222-8222-222222222204', 'Leafy Greens', 'Kuduraa Baalaa', 'ቅጠላ ቅጠል አትክልቶች', 'leafy-greens', true),
  ('22222222-2222-4222-8222-222222222205', 'Tropical & Citrus Fruits', 'Fuduraalee Mudhaa fi Loomii', 'ትሮፒካል እና ሲትረስ ፍራፍሬዎች', 'tropical-citrus', true),
  ('22222222-2222-4222-8222-222222222206', 'Chili & Garden Peppers', 'Qariyaa fi Barbaree Haaraa', 'ቃሪያ እና ትኩስ በርበሬ', 'peppers-chili', true)
ON CONFLICT (slug) DO NOTHING;
