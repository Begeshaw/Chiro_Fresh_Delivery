import { z } from 'zod';

export const createFeedbackSchema = z.object({
  order_id: z.string().uuid('Invalid order id'),
  rating: z.coerce.number().int().min(1, 'Minimum rating is 1').max(5, 'Maximum rating is 5'),
  comment: z.string().trim().max(500).optional().nullable(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  name_om: z.string().trim().max(80).optional().nullable(),
  name_am: z.string().trim().max(80).optional().nullable(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase letters, numbers, and hyphens'),
  is_active: z.boolean().optional().default(true),
});

export const updateCategorySchema = categorySchema.partial();

export const kebeleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  name_om: z.string().trim().max(100).optional().nullable(),
  name_am: z.string().trim().max(100).optional().nullable(),
  delivery_fee: z.coerce.number().min(0, 'Delivery fee cannot be negative').max(5000),
  is_active: z.boolean().optional().default(true),
});

export const updateKebeleSchema = kebeleSchema.partial();

export const createSettlementSchema = z.object({
  farmer_id: z.string().uuid('Invalid farmer id'),
  period_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  platform_fee_percent: z.coerce.number().min(0).max(50).optional().default(0),
  reference_note: z.string().trim().max(250).optional().nullable(),
});

export const paySettlementSchema = z.object({
  reference_note: z.string().trim().max(250).optional().nullable(),
});
