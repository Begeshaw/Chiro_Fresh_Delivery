import { createClient } from '@supabase/supabase-js';

let cachedAdminClient = null;

/**
 * Checks whether real Supabase server credentials are configured.
 */
export function isSupabaseConfigured() {
  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return (
    Boolean(url) &&
    Boolean(key) &&
    !url.includes('your-project-id') &&
    !key.includes('your-supabase-service-role-key')
  );
}

/**
 * Returns the server-only Supabase admin client (service_role).
 * NEVER expose SUPABASE_SERVICE_ROLE_KEY to the frontend.
 */
export function getSupabaseAdmin() {
  if (!isSupabaseConfigured()) {
    const err = new Error(
      'Supabase server credentials are not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server/.env.'
    );
    err.statusCode = 503;
    throw err;
  }

  if (!cachedAdminClient) {
    cachedAdminClient = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
  }

  return cachedAdminClient;
}
