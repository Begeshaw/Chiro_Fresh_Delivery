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

// Polyfill crypto.randomUUID safely for older mobile browsers or non-HTTPS LAN URLs
if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID !== 'function') {
  try {
    globalThis.crypto.randomUUID = () => {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    };
  } catch {
    // Read-only crypto object on restricted environments
  }
}

// Safe storage adapter so Edge Tracking Prevention or Safari Private Mode never crashes auth/cart
const memoryStorage = new Map();
const safeStorage = {
  getItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryStorage.has(key) ? memoryStorage.get(key) : null;
    }
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      memoryStorage.set(key, String(value));
    }
  },
  removeItem(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      memoryStorage.delete(key);
    }
  },
};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load script: ${src}`));
    document.head.appendChild(s);
  });
}

async function getCreateClient() {
  if (typeof window !== 'undefined' && window.supabase?.createClient) {
    return window.supabase.createClient;
  }
  const localVendorUrl = new URL('../vendor/supabase.js', import.meta.url).href;
  try {
    await loadScript(localVendorUrl);
  } catch {
    await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js');
  }
  if (!window.supabase?.createClient) {
    throw new Error('Supabase client library failed to initialize.');
  }
  return window.supabase.createClient;
}

const createClientFn = isSupabaseConfigured() ? await getCreateClient() : null;

export const supabase =
  createClientFn && isSupabaseConfigured()
    ? createClientFn(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          storage: safeStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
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
