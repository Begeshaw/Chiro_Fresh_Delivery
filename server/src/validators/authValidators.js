import { z } from 'zod';

/**
 * Allowed self-registration roles. 'admin' is intentionally excluded.
 */
export const PUBLIC_REGISTER_ROLES = ['customer', 'farmer', 'delivery'];

export const registerSchema = z
  .object({
    email: z.string().trim().email('Please enter a valid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(72, 'Password is too long'),
    full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
    phone: z
      .string()
      .trim()
      .min(9, 'Phone number is too short')
      .max(20, 'Phone number is too long'),
    role: z.enum(['customer', 'farmer', 'delivery'], {
      errorMap: () => ({ message: 'Role must be customer, farmer, or delivery' }),
    }),
    kebele_id: z.string().uuid('Invalid kebele selection').optional().nullable(),
    farm_name: z.string().trim().min(2).max(120).optional().nullable(),
    farm_location: z.string().trim().min(2).max(160).optional().nullable(),
    vehicle_type: z.string().trim().min(2).max(80).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'farmer' && !data.farm_name) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['farm_name'],
        message: 'Farm name is required for farmer accounts',
      });
    }
    if (data.role === 'delivery' && !data.vehicle_type) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['vehicle_type'],
        message: 'Vehicle type is required for delivery accounts',
      });
    }
  });

export const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().min(9).max(20).optional(),
  kebele_id: z.string().uuid().nullable().optional(),
  farm_name: z.string().trim().min(2).max(120).nullable().optional(),
  farm_location: z.string().trim().min(2).max(160).nullable().optional(),
  vehicle_type: z.string().trim().min(2).max(80).nullable().optional(),
  is_available: z.boolean().optional(),
});

export const updateUserApprovalSchema = z.object({
  approval_status: z.enum(['pending', 'approved', 'suspended']),
});
