/**
 * Live Supabase RLS verification script.
 * Usage (after applying migrations to Supabase):
 *   node --env-file=server/.env tests/rls-live-check.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createClient } = require('../server/node_modules/@supabase/supabase-js');

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY to run live RLS checks.');
  process.exit(1);
}

const anon = createClient(url, anonKey);
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

async function run() {
  console.log('1. Checking anonymous access to private tables is denied/empty...');
  const { data: anonOrders } = await anon.from('orders').select('id');
  assert.equal((anonOrders || []).length, 0, 'Anon should never see orders');

  const { data: anonWallet } = await anon.from('wallet_entries').select('id');
  assert.equal((anonWallet || []).length, 0, 'Anon should never see wallet_entries');

  const { error: anonInsertOrderErr } = await anon.from('orders').insert({
    order_number: 'FAKE-1',
    delivery_address: 'Test',
    customer_phone: '0911000000',
    payment_method: 'cod',
    subtotal: 10,
    delivery_fee: 0,
    total_amount: 10,
    delivery_code: '123456',
    idempotency_key: 'fake-rls-test',
  });
  assert.ok(anonInsertOrderErr, 'Anon insert into orders must fail under RLS');

  const { data: kebeles, error: kebErr } = await admin.from('kebeles').select('id').limit(1);
  assert.ifError(kebErr);
  console.log(`2. Verified service_role connection (${kebeles.length} sample kebele row(s) found).`);
  console.log('Live RLS baseline checks PASSED.');
}

run().catch((err) => {
  console.error('Live RLS check FAILED:', err);
  process.exit(1);
});
