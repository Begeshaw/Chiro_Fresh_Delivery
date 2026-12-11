import { getSupabaseAdmin } from '../services/supabaseAdmin.js';

/**
 * Verifies the Bearer JWT with Supabase Auth and loads the user's profile
 * (role and approval_status) from PostgreSQL.
 * Accepts an optional dependency resolver for clean unit/Supertest testing.
 */
export function createAuthMiddleware(getClient = getSupabaseAdmin) {
  return async function requireAuth(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const token = authHeader.slice(7).trim();
      if (!token) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const supabase = getClient();
      const { data: userData, error: authError } = await supabase.auth.getUser(token);

      if (authError || !userData?.user) {
        return res.status(401).json({ error: 'Invalid or expired access token' });
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userData.user.id)
        .single();

      if (profileError || !profile) {
        return res.status(403).json({ error: 'User profile not found' });
      }

      if (profile.approval_status === 'suspended') {
        return res.status(403).json({
          error: 'Account suspended. Please contact the Chiro Fresh Delivery administrator.',
          code: 'ACCOUNT_SUSPENDED',
        });
      }

      req.user = userData.user;
      req.profile = profile;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Restricts a route to specific roles and (by default) approved accounts.
 */
export function requireRole(allowedRoles, options = { requireApproved: true }) {
  return function roleGuard(req, res, next) {
    if (!req.profile) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    if (!allowedRoles.includes(req.profile.role)) {
      return res.status(403).json({ error: 'Forbidden: insufficient role permissions' });
    }

    if (options.requireApproved && req.profile.approval_status !== 'approved') {
      return res.status(403).json({
        error: 'Account is pending administrator approval',
        code: 'ACCOUNT_PENDING_APPROVAL',
      });
    }

    return next();
  };
}
