import { updateUserApprovalSchema } from '../validators/authValidators.js';
import { getSupabaseAdmin } from '../services/supabaseAdmin.js';

/**
 * Admin controllers for user listing and farmer/driver account approvals.
 */
export function createAdminUserController(getClient = getSupabaseAdmin) {
  return {
    /**
     * GET /api/admin/users
     * Paginated list of user profiles filterable by role and approval_status.
     */
    async listUsers(req, res, next) {
      try {
        const supabase = getClient();
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
        const from = (page - 1) * limit;
        const to = from + limit - 1;

        let query = supabase
          .from('profiles')
          .select('*', { count: 'exact' })
          .order('created_at', { ascending: false })
          .range(from, to);

        if (req.query.role) {
          query = query.eq('role', req.query.role);
        }
        if (req.query.approval_status) {
          query = query.eq('approval_status', req.query.approval_status);
        }

        const { data, count, error } = await query;
        if (error) {
          return next(error);
        }

        return res.status(200).json({
          users: data || [],
          pagination: {
            page,
            limit,
            total: count || 0,
            totalPages: Math.max(1, Math.ceil((count || 0) / limit)),
          },
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * PATCH /api/admin/users/:id/status
     * Approves, marks pending, or suspends a user account.
     */
    async updateUserApproval(req, res, next) {
      try {
        const { id } = req.params;
        if (id === req.user.id) {
          return res.status(400).json({
            error: 'Administrators cannot change their own approval status',
          });
        }

        const parsed = updateUserApprovalSchema.parse(req.body);
        const supabase = getClient();

        const { data: updated, error } = await supabase
          .from('profiles')
          .update({ approval_status: parsed.approval_status })
          .eq('id', id)
          .select('*')
          .single();

        if (error || !updated) {
          return res.status(404).json({ error: 'User profile not found' });
        }

        // Record audit log and send in-app notification (best-effort)
        await supabase.from('audit_logs').insert({
          actor_id: req.user.id,
          action: `user_status_${parsed.approval_status}`,
          entity_type: 'profile',
          entity_id: id,
          metadata: { approval_status: parsed.approval_status, role: updated.role },
        });

        await supabase.from('notifications').insert({
          user_id: id,
          title: 'Account status updated',
          body: `Your ${updated.role} account status is now: ${parsed.approval_status}.`,
          type: 'account',
        });

        return res.status(200).json({ user: updated });
      } catch (err) {
        return next(err);
      }
    },
  };
}
