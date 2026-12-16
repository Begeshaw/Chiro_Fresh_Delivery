import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export function getAdminClient() {
  const url = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Edge Function secrets.');
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function authenticateRequest(
  req: Request,
  allowedRoles?: string[],
  requireApproved = true
) {
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { error: 'Authentication required', status: 401 };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { error: 'Authentication required', status: 401 };
  }

  const supabase = getAdminClient();
  const { data: userData, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !userData?.user) {
    return { error: 'Invalid or expired access token', status: 401 };
  }

  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userData.user.id)
    .single();

  if (profErr || !profile) {
    return { error: 'User profile not found', status: 403 };
  }

  if (profile.approval_status === 'suspended') {
    return { error: 'Account suspended. Contact administrator.', status: 403, code: 'ACCOUNT_SUSPENDED' };
  }

  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    return { error: 'Forbidden: insufficient role permissions', status: 403 };
  }

  if (requireApproved && profile.approval_status !== 'approved') {
    return { error: 'Account is pending administrator approval', status: 403, code: 'ACCOUNT_PENDING_APPROVAL' };
  }

  return { supabase, user: userData.user, profile };
}
