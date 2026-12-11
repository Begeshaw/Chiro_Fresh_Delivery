import { registerSchema, updateProfileSchema } from '../validators/authValidators.js';
import { getSupabaseAdmin } from '../services/supabaseAdmin.js';

/**
 * Creates auth & profile controllers with injectable Supabase client getter.
 */
export function createAuthController(getClient = getSupabaseAdmin) {
  return {
    /**
     * POST /api/auth/register
     * Registers a customer, farmer, or delivery account. Admin is never allowed.
     */
    async register(req, res, next) {
      try {
        if (req.body?.role === 'admin') {
          return res.status(403).json({
            error: 'Administrator accounts cannot be self-registered',
          });
        }

        const parsed = registerSchema.parse(req.body);
        const supabase = getClient();

        const { data: authData, error: createError } = await supabase.auth.admin.createUser({
          email: parsed.email,
          password: parsed.password,
          email_confirm: true,
          user_metadata: {
            full_name: parsed.full_name,
            phone: parsed.phone,
            role: parsed.role,
          },
        });

        if (createError) {
          const status = createError.message?.toLowerCase().includes('already') ? 409 : 400;
          return res.status(status).json({ error: createError.message });
        }

        const userId = authData.user.id;
        const approvalStatus = parsed.role === 'customer' ? 'approved' : 'pending';

        // Update optional role-specific profile fields created by the auth trigger
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .update({
            full_name: parsed.full_name,
            phone: parsed.phone,
            kebele_id: parsed.kebele_id ?? null,
            farm_name: parsed.role === 'farmer' ? parsed.farm_name ?? null : null,
            farm_location: parsed.role === 'farmer' ? parsed.farm_location ?? null : null,
            vehicle_type: parsed.role === 'delivery' ? parsed.vehicle_type ?? null : null,
          })
          .eq('id', userId)
          .select('*')
          .single();

        if (profileError) {
          return next(profileError);
        }

        return res.status(201).json({
          message:
            approvalStatus === 'pending'
              ? 'Registration successful. Your account is pending administrator approval.'
              : 'Registration successful. You can now log in.',
          user: {
            id: userId,
            email: authData.user.email,
            role: profile.role,
            approval_status: profile.approval_status,
          },
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/auth/me
     * Returns the current authenticated user's profile and email.
     */
    async getMe(req, res) {
      return res.status(200).json({
        user: {
          id: req.user.id,
          email: req.user.email,
          ...req.profile,
        },
      });
    },

    /**
     * PATCH /api/auth/me
     * Updates allowed profile fields only; never role or approval_status.
     */
    async updateMe(req, res, next) {
      try {
        const parsed = updateProfileSchema.parse(req.body);
        const supabase = getClient();

        const { data: updated, error } = await supabase
          .from('profiles')
          .update(parsed)
          .eq('id', req.user.id)
          .select('*')
          .single();

        if (error) {
          return next(error);
        }

        return res.status(200).json({
          user: {
            id: req.user.id,
            email: req.user.email,
            ...updated,
          },
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
