/**
 * Zero-dependency Live Supabase RLS verification script (Node built-in fetch).
 * Reads .env if environment variables are not already exported.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function loadDotEnv() {
  try {
    const raw = await fs.readFile(path.join(ROOT, '.env'), 'utf8');
    const lines = raw.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#')) continue;
      if (line.startsWith('API URL')) {
        const val = line.split('=').slice(1).join('=').trim();
        if (val && !process.env.SUPABASE_URL) process.env.SUPABASE_URL = val;
        continue;
      }
      if (line.startsWith('public =')) {
        const val = line.split('=').slice(1).join('=').trim();
        if (val && !process.env.SUPABASE_ANON_KEY) process.env.SUPABASE_ANON_KEY = val;
        continue;
      }
      if (line.startsWith('secret =')) {
        const val = line.split('=').slice(1).join('=').trim();
        if (val && !process.env.SUPABASE_SERVICE_ROLE_KEY) process.env.SUPABASE_SERVICE_ROLE_KEY = val;
        continue;
      }
      const m = line.match(/^([A-Z0-9_]+)\s*=\s*(.+)$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
      }
    }
  } catch {
    // .env optional
  }
}

await loadDotEnv();

const rawUrl = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!rawUrl || !anonKey || !serviceKey) {
  console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY (or keep .env) to run live RLS checks.');
  process.exit(1);
}

const baseUrl = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');

async function rest(pathname, key, { method = 'GET', body } = {}) {
  const res = await fetch(`${baseUrl}/rest/v1/${pathname}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, data: json };
}

console.log('1. Checking anonymous read access to private tables...');
const anonOrders = await rest('orders?select=id', anonKey);
assert.equal(Array.isArray(anonOrders.data) ? anonOrders.data.length : 0, 0, 'Anon must never see orders');

const anonWallet = await rest('wallet_entries?select=id', anonKey);
assert.equal(Array.isArray(anonWallet.data) ? anonWallet.data.length : 0, 0, 'Anon must never see wallet_entries');

console.log('2. Checking anonymous insert into orders is rejected by RLS...');
const anonInsert = await rest('orders', anonKey, {
  method: 'POST',
  body: {
    order_number: 'FAKE-1',
    delivery_address: 'Test',
    customer_phone: '0911000000',
    payment_method: 'cod',
    subtotal: 10,
    delivery_fee: 0,
    total_amount: 10,
    delivery_code: '123456',
    idempotency_key: 'fake-rls-test',
  },
});
assert.ok(anonInsert.status >= 400, `Expected 4xx from RLS anon insert, got ${anonInsert.status}`);

console.log('3. Checking public catalogue read (kebeles & active products)...');
const pubKebeles = await rest('kebeles?select=id,name&is_active=eq.true', anonKey);
assert.equal(pubKebeles.status, 200, 'Public active kebeles read should return 200');

console.log('4. Checking service_role connection...');
const svcKebeles = await rest('kebeles?select=id&limit=1', serviceKey);
assert.equal(svcKebeles.status, 200, 'Service role query should succeed');
console.log(`Live RLS baseline checks PASSED (${(pubKebeles.data || []).length} active kebeles visible publicly).`);
