import { z } from 'zod';

export const initChapaSchema = z.object({
  order_id: z.string().uuid('Invalid order id'),
  phone_number: z
    .string()
    .trim()
    .regex(/^(09|07)\d{8}$/, 'Enter a 10-digit Ethiopian number starting with 09 or 07')
    .optional(),
});

export const walletPaySchema = z.object({
  order_id: z.string().uuid('Invalid order id'),
  idempotency_key: z.string().trim().min(8).max(120),
});

export const walletTopupSchema = z.object({
  amount: z.coerce
    .number()
    .positive('Top-up amount must be greater than 0')
    .max(10000, 'Test wallet top-up is limited to 10,000 ETB at a time'),
  idempotency_key: z.string().trim().min(8).max(120),
});
