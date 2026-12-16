import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { ENV } from './env.js';

export const SUPABASE_URL = ENV.SUPABASE_URL;
export const SUPABASE_ANON_KEY = ENV.SUPABASE_ANON_KEY;

export function isSupabaseConfigured() {
  return (
    Boolean(SUPABASE_URL) &&
    Boolean(SUPABASE_ANON_KEY) &&
    !SUPABASE_URL.includes('your-project-id') &&
    !SUPABASE_ANON_KEY.includes('your-supabase')
  );
}

export const supabase = isSupabaseConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

/**
 * Calls a Supabase Edge Function with the user's current JWT access token.
 */
export async function callEdgeFunction(fnName, { method = 'POST', body = null, query = '' } = {}) {
  if (!supabase) {
    throw new Error('Supabase is not configured in js/config/env.js');
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;

  const qs = query ? `?${query}` : '';
  const url = `${SUPABASE_URL}/functions/v1/${fnName}${qs}`;

  const headers = {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method,
    headers,
    ...(body !== null && method !== 'GET' ? { body: JSON.stringify(body) } : {}),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(payload.error || `Edge Function error (${response.status})`);
    err.status = response.status;
    err.code = payload.code;
    throw err;
  }

  return payload;
}
