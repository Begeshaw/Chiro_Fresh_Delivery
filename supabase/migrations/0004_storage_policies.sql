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
