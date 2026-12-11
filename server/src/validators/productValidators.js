import { z } from 'zod';

export const ALLOWED_UNITS = ['kg', 'gram', 'liter', 'bunch', 'piece', 'quintal', 'crate'];
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

export const createProductSchema = z.object({
  category_id: z.string().uuid('Please choose a valid category'),
  name: z.string().trim().min(2, 'Product name must be at least 2 characters').max(120),
  description: z.string().trim().max(600).optional().nullable(),
  unit: z.enum(ALLOWED_UNITS),
  price: z.coerce.number().positive('Price must be greater than 0').max(1000000),
  stock_qty: z.coerce.number().int('Quantity must be a whole number').min(0).max(100000),
  low_stock_threshold: z.coerce.number().int().min(0).max(1000).optional().default(5),
  harvest_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Harvest date must be YYYY-MM-DD')
    .optional(),
  image_url: z.string().url('Image URL must be valid').optional().nullable(),
  is_active: z.boolean().optional().default(true),
});

export const updateProductSchema = createProductSchema.partial();

export const uploadUrlSchema = z.object({
  mime_type: z.enum(ALLOWED_IMAGE_MIME_TYPES, {
    errorMap: () => ({ message: 'Only JPG, PNG, or WebP images are allowed' }),
  }),
  file_size: z.coerce
    .number()
    .int()
    .positive('File cannot be empty')
    .max(MAX_IMAGE_SIZE_BYTES, 'Image must be 2 MB or smaller'),
});
