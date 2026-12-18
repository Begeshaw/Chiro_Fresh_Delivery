import { callEdgeFunction, supabase } from '../config/supabaseClient.js';
import { getBasePath } from '../utils/formatters.js';

export async function getSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data?.session || null;
}

export async function getCurrentProfile() {
  if (!supabase) return null;
  const session = await getSession();
  if (!session?.user) return null;

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', session.user.id)
    .single();

  if (error || !profile) return null;
  return { ...profile, email: session.user.email };
}

export async function signIn(email, password) {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const err = new Error(
      /not confirmed/i.test(error.message)
        ? 'Email not confirmed yet. Check your inbox (and Spam) for the verification link, or resend it below.'
        : error.message
    );
    err.code = /not confirmed/i.test(error.message) ? 'EMAIL_NOT_CONFIRMED' : error.code;
    throw err;
  }

  const profile = await getCurrentProfile();
  if (profile?.approval_status === 'suspended') {
    await supabase.auth.signOut();
    throw new Error('Your account is suspended. Please contact the administrator.');
  }
  return { session: data.session, profile };
}

export async function resendConfirmation(email) {
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase.auth.resend({ type: 'signup', email });
  if (error) throw new Error(error.message);
}

export async function signOut() {
  if (supabase) await supabase.auth.signOut();
  window.location.assign(`${getBasePath()}pages/login.html`);
}

export async function registerAccount(payload) {
  if (!supabase) throw new Error('Supabase is not configured');
  if (payload.role === 'admin') {
    throw new Error('Administrator accounts cannot be self-registered.');
  }

  try {
    return await callEdgeFunction('auth-register', { method: 'POST', body: payload });
  } catch (err) {
    // Fall back to direct Supabase Auth signup if Edge Function is not deployed yet
    if (err?.status && err.status !== 404) throw err;

    const { data, error } = await supabase.auth.signUp({
      email: payload.email,
      password: payload.password,
      options: {
        data: {
          full_name: payload.full_name,
          phone: payload.phone,
          role: payload.role,
          kebele_id: payload.kebele_id || null,
          farm_name: payload.farm_name || null,
          farm_location: payload.farm_location || null,
          vehicle_type: payload.vehicle_type || null,
        },
      },
    });
    if (error) {
      if (/rate limit/i.test(error.message)) {
        throw new Error(
          'Supabase Auth email confirmation limit reached. In your Supabase Dashboard open Authentication -> Sign In / Providers -> Email, turn OFF "Confirm email" and click Save (or deploy the auth-register Edge Function), then submit again.'
        );
      }
      throw new Error(error.message);
    }

    // Ensure profile extended fields are synced when a session is active immediately
    if (data.session) {
      await updateOwnProfile({
        kebele_id: payload.kebele_id || null,
        farm_name: payload.farm_name || null,
        farm_location: payload.farm_location || null,
        vehicle_type: payload.vehicle_type || null,
      }).catch(() => {});

      if (payload.role === 'farmer' || payload.role === 'delivery') {
        await supabase.auth.signOut();
      }
    }

    const needsAdmin = payload.role === 'farmer' || payload.role === 'delivery';
    return {
      user: data.user,
      approval_status: needsAdmin ? 'pending' : 'approved',
      message: needsAdmin
        ? 'Account registered! An administrator must review and approve your Farmer/Driver account before dashboard access.'
        : data.session
          ? 'Customer account registered! You can now log in and start shopping.'
          : 'Customer account created! Please confirm your email (if required by Supabase) and log in.',
    };
  }
}

export async function sendPasswordReset(email) {
  if (!supabase) throw new Error('Supabase is not configured');
  const redirectTo = new URL(`${getBasePath()}pages/reset-password.html?mode=update`, window.location.href).href;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw new Error(error.message);
}

export async function updatePassword(newPassword) {
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
}

export async function updateOwnProfile(updates) {
  if (!supabase) throw new Error('Supabase is not configured');
  const session = await getSession();
  if (!session?.user) throw new Error('Authentication required');

  const safeFields = {};
  for (const key of ['full_name', 'phone', 'kebele_id', 'farm_name', 'farm_location', 'vehicle_type', 'is_available']) {
    if (key in updates) safeFields[key] = updates[key];
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(safeFields)
    .eq('id', session.user.id)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export function getDashboardUrl(role) {
  const base = getBasePath();
  if (role === 'admin') return `${base}pages/admin/dashboard.html`;
  if (role === 'farmer') return `${base}pages/farmer/dashboard.html`;
  if (role === 'delivery') return `${base}pages/delivery/dashboard.html`;
  return `${base}pages/customer/dashboard.html`;
}

export async function requireRole(allowedRoles, { requireApproved = true } = {}) {
  const base = getBasePath();
  const profile = await getCurrentProfile();
  if (!profile) {
    window.location.assign(`${base}pages/login.html`);
    return null;
  }
  if (profile.approval_status === 'suspended') {
    await signOut();
    return null;
  }
  if (requireApproved && profile.approval_status === 'pending') {
    window.location.assign(`${base}pages/pending-approval.html`);
    return null;
  }
  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    window.location.assign(getDashboardUrl(profile.role));
    return null;
  }
  return profile;
}
