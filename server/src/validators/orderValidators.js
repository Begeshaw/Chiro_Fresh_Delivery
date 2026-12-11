import { z } from 'zod';

export const createOrderSchema = z.object({
  kebele_id: z.string().uuid('Please choose a valid Chiro kebele'),
  delivery_address: z.string().trim().min(3, 'Please enter a delivery address').max(250),
  customer_phone: z.string().trim().min(9, 'Please enter a valid phone number').max(20),
  payment_method: z.enum(['chapa', 'wallet', 'cod']),
  idempotency_key: z.string().trim().min(8, 'Idempotency key is required').max(120),
  notes: z.string().trim().max(400).optional().nullable(),
  items: z
    .array(
      z.object({
        product_id: z.string().uuid('Invalid product id'),
        quantity: z.coerce.number().int('Quantity must be a whole number').min(1).max(1000),
      })
    )
    .min(1, 'Cart cannot be empty')
    .max(50),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a cancellation reason').max(250).optional(),
});

export const rejectOrderSchema = z.object({
  rejection_reason: z.string().trim().min(3, 'Please provide a reason for rejecting').max(250),
});
