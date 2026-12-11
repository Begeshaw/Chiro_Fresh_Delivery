import crypto from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createChapaClient } from '../src/services/chapaService.js';

function createPaymentMockSupabase() {
  const profiles = new Map([
    ['customer-1', { id: 'customer-1', full_name: 'Bontu Mohammed', role: 'customer', approval_status: 'approved' }],
  ]);

  const orders = new Map([
    [
      '11111111-1111-4111-8111-111111111111',
      {
        id: '11111111-1111-4111-8111-111111111111',
        order_number: 'CFD-20261211-1001',
        customer_id: 'customer-1',
        farmer_id: 'farmer-1',
        customer_phone: '+251900123456',
        status: 'pending',
        payment_method: 'chapa',
        payment_status: 'unpaid',
        total_amount: 175,
      },
    ],
  ]);

  const payments = [];
  const walletEntries = [];
  const notifications = [];

  const client = {
    auth: {
      async getUser(token) {
        const id = token.replace('token:', '');
        const p = profiles.get(id);
        return p ? { data: { user: { id, email: 'bontu@test.local' } }, error: null } : { data: { user: null }, error: { message: 'Invalid' } };
      },
    },
    async rpc(fnName, params) {
      if (fnName === 'record_wallet_entry') {
        const existing = walletEntries.find((w) => w.tx_ref === params.p_tx_ref);
        if (existing) return { data: existing, error: null };

        const userEntries = walletEntries.filter((w) => w.user_id === params.p_user_id);
        const current = userEntries.length ? userEntries[userEntries.length - 1].balance_after : 0;
        const delta = params.p_entry_type === 'debit' ? -params.p_amount : params.p_amount;
        const nextBalance = current + delta;

        if (nextBalance < 0) {
          return {
            data: null,
            error: { message: `Insufficient wallet balance (available: ${current}, required: ${params.p_amount})` },
          };
        }

        const entry = {
          id: `wal-${walletEntries.length + 1}`,
          user_id: params.p_user_id,
          order_id: params.p_order_id,
          entry_type: params.p_entry_type,
          amount: params.p_amount,
          signed_amount: delta,
          balance_after: nextBalance,
          tx_ref: params.p_tx_ref,
          description: params.p_description,
          created_at: new Date().toISOString(),
        };
        walletEntries.push(entry);
        return { data: entry, error: null };
      }
      throw new Error(`Unexpected RPC ${fnName}`);
    },
    from(table) {
      if (table === 'profiles') {
        let idFilter = null;
        const b = {
          select() { return b; },
          eq(c, v) { if (c === 'id') idFilter = v; return b; },
          async single() {
            const p = profiles.get(idFilter);
            return p ? { data: p, error: null } : { data: null, error: { message: 'Not found' } };
          },
        };
        return b;
      }

      if (table === 'orders') {
        let idFilter = null;
        let updateData = null;
        const b = {
          select() { return b; },
          eq(c, v) { if (c === 'id') idFilter = v; return b; },
          update(payload) { updateData = payload; return b; },
          async single() {
            const ord = orders.get(idFilter);
            if (!ord) return { data: null, error: { message: 'Not found' } };
            if (updateData) Object.assign(ord, updateData);
            return { data: ord, error: null };
          },
        };
        return b;
      }

      if (table === 'payments') {
        const state = { filters: {}, insertRow: null, updateData: null };
        const findOne = () =>
          payments.find((p) =>
            Object.entries(state.filters).every(([k, v]) => p[k] === v)
          );
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          insert(row) { state.insertRow = row; return b; },
          update(payload) { state.updateData = payload; return b; },
          async single() {
            if (state.insertRow) {
              const created = { id: `pay-${payments.length + 1}`, ...state.insertRow };
              payments.push(created);
              return { data: created, error: null };
            }
            const found = findOne();
            if (!found) return { data: null, error: { message: 'Not found' } };
            if (state.updateData) Object.assign(found, state.updateData);
            return { data: found, error: null };
          },
        };
        return b;
      }

      if (table === 'wallet_entries') {
        const state = { userId: null };
        const b = {
          select() { return b; },
          eq(c, v) { if (c === 'user_id') state.userId = v; return b; },
          order() { return b; },
          limit() { return b; },
          range() { return b; },
          async maybeSingle() {
            const rows = walletEntries.filter((w) => w.user_id === state.userId);
            return { data: rows.length ? rows[rows.length - 1] : null, error: null };
          },
          then(resolve, reject) {
            const rows = walletEntries.filter((w) => w.user_id === state.userId).slice().reverse();
            return Promise.resolve({ data: rows, count: rows.length, error: null }).then(
              resolve,
              reject
            );
          },
        };
        return b;
      }

      if (table === 'notifications') {
        return {
          async insert(row) { notifications.push(row); return { error: null }; },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };

  return { client, orders, payments, walletEntries };
}

describe('Chapa Payment Verification & Append-Only Wallet API', () => {
  const orderId = '11111111-1111-4111-8111-111111111111';

  it('initializes Chapa payment, rejects bad webhook signature, rejects mismatched amount, and verifies valid webhook', async () => {
    process.env.CHAPA_SECRET_KEY = 'CHASECK_TEST-unit-test-secret';
    process.env.CHAPA_WEBHOOK_SECRET = 'webhook-secret-123';

    const mock = createPaymentMockSupabase();
    let verifyResponse = {
      status: 'success',
      data: { status: 'success', amount: 175, currency: 'ETB', tx_ref: '' },
    };

    const fetchSpy = vi.fn(async (url) => {
      if (String(url).includes('/transaction/initialize')) {
        return {
          ok: true,
          json: async () => ({
            status: 'success',
            data: { checkout_url: 'https://checkout.chapa.co/test-123' },
          }),
        };
      }
      if (String(url).includes('/transaction/verify/')) {
        return {
          ok: true,
          json: async () => verifyResponse,
        };
      }
      throw new Error(`Unexpected fetch URL ${url}`);
    });

    const app = createApp({
      getSupabaseClient: () => mock.client,
      chapaClient: createChapaClient(fetchSpy),
    });

    // 1. Initialize payment
    const initRes = await request(app)
      .post('/api/payments/chapa/initialize')
      .set('Authorization', 'Bearer token:customer-1')
      .send({ order_id: orderId, phone_number: '0900123456' });

    expect(initRes.status).toBe(200);
    expect(initRes.body.checkout_url).toBe('https://checkout.chapa.co/test-123');
    const txRef = initRes.body.tx_ref;

    // 2. Forged webhook signature is rejected
    const badSig = await request(app)
      .post('/api/payments/chapa/webhook')
      .set('x-chapa-signature', 'bad-signature')
      .send({ tx_ref: txRef });
    expect(badSig.status).toBe(401);

    // 3. Valid signature, but Chapa /verify returns mismatched amount -> rejected, order stays unpaid
    const payloadStr = JSON.stringify({ tx_ref: txRef });
    const validSig = crypto
      .createHmac('sha256', process.env.CHAPA_WEBHOOK_SECRET)
      .update(payloadStr)
      .digest('hex');

    verifyResponse = {
      status: 'success',
      data: { status: 'success', amount: 50, currency: 'ETB', tx_ref: txRef },
    };

    const mismatchRes = await request(app)
      .post('/api/payments/chapa/webhook')
      .set('Content-Type', 'application/json')
      .set('x-chapa-signature', validSig)
      .send(payloadStr);
    expect(mismatchRes.status).toBe(400);
    expect(mock.orders.get(orderId).payment_status).toBe('unpaid');

    // Reset payment status back to pending for clean verify test
    mock.payments[0].status = 'pending';
    verifyResponse = {
      status: 'success',
      data: { status: 'success', amount: 175, currency: 'ETB', tx_ref: txRef, reference: 'CHAPA-REF-1' },
    };

    const okRes = await request(app)
      .post('/api/payments/chapa/webhook')
      .set('Content-Type', 'application/json')
      .set('x-chapa-signature', validSig)
      .send(payloadStr);
    expect(okRes.status).toBe(200);
    expect(mock.orders.get(orderId).payment_status).toBe('paid');
    expect(mock.payments[0].status).toBe('success');
  });

  it('supports test wallet top-up, prevents negative balance, and pays order cleanly', async () => {
    const mock = createPaymentMockSupabase();
    const app = createApp({ getSupabaseClient: () => mock.client });

    // Paying with 0 balance fails with 409
    const failPay = await request(app)
      .post('/api/payments/wallet')
      .set('Authorization', 'Bearer token:customer-1')
      .send({ order_id: orderId, idempotency_key: 'wal-pay-001' });
    expect(failPay.status).toBe(409);

    // Top up 200 ETB in test mode
    const topupRes = await request(app)
      .post('/api/wallet/topup')
      .set('Authorization', 'Bearer token:customer-1')
      .send({ amount: 200, idempotency_key: 'topup-test-001' });
    expect(topupRes.status).toBe(201);
    expect(topupRes.body.balance).toBe(200);

    // Pay 175 ETB order -> balance becomes 25 ETB
    const payRes = await request(app)
      .post('/api/payments/wallet')
      .set('Authorization', 'Bearer token:customer-1')
      .send({ order_id: orderId, idempotency_key: 'wal-pay-002' });
    expect(payRes.status).toBe(200);
    expect(payRes.body.order.payment_status).toBe('paid');
    expect(payRes.body.wallet_entry.balance_after).toBe(25);

    const walletRes = await request(app)
      .get('/api/wallet')
      .set('Authorization', 'Bearer token:customer-1');
    expect(walletRes.status).toBe(200);
    expect(walletRes.body.balance).toBe(25);
    expect(walletRes.body.entries).toHaveLength(2);
  });
});
