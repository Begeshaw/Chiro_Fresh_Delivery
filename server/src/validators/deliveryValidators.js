import { z } from 'zod';

export const assignDeliverySchema = z.object({
  order_id: z.string().uuid('Invalid order id'),
  driver_id: z.string().uuid('Invalid driver id'),
});

export const completeDeliverySchema = z.object({
  delivery_code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Delivery code must be a 6-digit number'),
});

export const failDeliverySchema = z.object({
  failure_reason: z.string().trim().min(3, 'Please enter a failure reason').max(300),
});
