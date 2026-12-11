import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

function createAdminFeedbackMock() {
  const farmerId = '11111111-1111-4111-8111-111111111111';
  const profiles = new Map([
    ['admin-1', { id: 'admin-1', full_name: 'Admin', role: 'admin', approval_status: 'approved' }],
    ['customer-1', { id: 'customer-1', full_name: 'Customer', role: 'customer', approval_status: 'approved' }],
    [farmerId, { id: farmerId, full_name: 'Farmer One', role: 'farmer', approval_status: 'approved' }],
  ]);

  const orders = new Map([
    [
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        order_number: 'CFD-DELIVERED',
        customer_id: 'customer-1',
        farmer_id: farmerId,
        status: 'delivered',
        subtotal: 200,
        delivery_fee: 30,
        total_amount: 230,
        delivered_at: '2026-12-10T12:00:00Z',
        created_at: '2026-12-10T10:00:00Z',
        kebele: { id: 'k-1', name: 'Kebele 01' },
      },
    ],
    [
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
        order_number: 'CFD-PENDING',
        customer_id: 'customer-1',
        farmer_id: farmerId,
        status: 'pending',
        subtotal: 100,
        delivery_fee: 25,
        total_amount: 125,
        created_at: '2026-12-11T10:00:00Z',
        kebele: { id: 'k-2', name: 'Kebele 02' },
      },
    ],
  ]);

  const orderItems = [
    { order_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', product_name: 'Tomatoes', quantity: 4, line_total: 200 },
  ];
  const feedbacks = [];
  const categories = [];
  const kebeles = [];
  const settlements = [];
  const auditLogs = [];
  const notifications = [];

  const client = {
    auth: {
      async getUser(token) {
        const id = token.replace('token:', '');
        const p = profiles.get(id);
        return p ? { data: { user: { id, email: `${id}@test.local` } }, error: null } : { data: { user: null }, error: { message: 'Invalid' } };
      },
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
        const state = { filters: {} };
        const apply = () => {
          let rows = Array.from(orders.values());
          for (const [k, v] of Object.entries(state.filters)) rows = rows.filter((r) => r[k] === v);
          return rows;
        };
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          order() { return b; },
          range() { return b; },
          async single() {
            const row = apply()[0];
            return row ? { data: row, error: null } : { data: null, error: { message: 'Not found' } };
          },
          then(resolve, reject) {
            const rows = apply();
            return Promise.resolve({ data: rows, count: rows.length, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'order_items') {
        const b = {
          select() { return b; },
          then(resolve, reject) {
            return Promise.resolve({ data: orderItems, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'feedback') {
        const state = { filters: {}, insertRow: null };
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          order() { return b; },
          limit() { return b; },
          insert(row) { state.insertRow = row; return b; },
          async maybeSingle() {
            const found = feedbacks.find((f) => f.order_id === state.filters.order_id);
            return { data: found || null, error: null };
          },
          async single() {
            const created = { id: `fb-${feedbacks.length + 1}`, created_at: new Date().toISOString(), ...state.insertRow };
            feedbacks.push(created);
            return { data: created, error: null };
          },
          then(resolve, reject) {
            return Promise.resolve({ data: feedbacks, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'categories' || table === 'kebeles') {
        const store = table === 'categories' ? categories : kebeles;
        const state = { filters: {}, insertRow: null, updateData: null };
        const b = {
          select() { return b; },
          order() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          insert(row) { state.insertRow = row; return b; },
          update(payload) { state.updateData = payload; return b; },
          async single() {
            if (state.insertRow) {
              const created = { id: `${table}-${store.length + 1}`, ...state.insertRow };
              store.push(created);
              return { data: created, error: null };
            }
            const found = store.find((x) => x.id === state.filters.id);
            if (!found) return { data: null, error: { message: 'Not found' } };
            Object.assign(found, state.updateData);
            return { data: found, error: null };
          },
          then(resolve, reject) {
            return Promise.resolve({ data: store, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'settlements') {
        const state = { filters: {}, insertRow: null, updateData: null };
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          order() { return b; },
          insert(row) { state.insertRow = row; return b; },
          update(payload) { state.updateData = payload; return b; },
          async single() {
            if (state.insertRow) {
              const created = { id: `set-${settlements.length + 1}`, created_at: new Date().toISOString(), ...state.insertRow };
              settlements.push(created);
              return { data: created, error: null };
            }
            const found = settlements.find((x) => x.id === state.filters.id);
            if (!found) return { data: null, error: { message: 'Not found' } };
            Object.assign(found, state.updateData);
            return { data: found, error: null };
          },
          then(resolve, reject) {
            let rows = settlements;
            if (state.filters.farmer_id) rows = rows.filter((s) => s.farmer_id === state.filters.farmer_id);
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'audit_logs') {
        return { async insert(r) { auditLogs.push(r); return { error: null }; } };
      }
      if (table === 'notifications') {
        return { async insert(r) { notifications.push(r); return { error: null }; } };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };

  return { client, farmerId, auditLogs, notifications };
}

describe('Feedback, Admin Reports, Categories/Kebeles & Settlements API', () => {
  const deliveredOrderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  const pendingOrderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

  it('allows customer to rate a delivered order once and blocks duplicates or undelivered orders', async () => {
    const mock = createAdminFeedbackMock();
    const app = createApp({ getSupabaseClient: () => mock.client });

    const pendingRate = await request(app)
      .post('/api/feedback')
      .set('Authorization', 'Bearer token:customer-1')
      .send({ order_id: pendingOrderId, rating: 5 });
    expect(pendingRate.status).toBe(400);

    const firstRate = await request(app)
      .post('/api/feedback')
      .set('Authorization', 'Bearer token:customer-1')
      .send({ order_id: deliveredOrderId, rating: 5, comment: 'Very fresh tomatoes!' });
    expect(firstRate.status).toBe(201);
    expect(firstRate.body.feedback.rating).toBe(5);

    const dupRate = await request(app)
      .post('/api/feedback')
      .set('Authorization', 'Bearer token:customer-1')
      .send({ order_id: deliveredOrderId, rating: 4 });
    expect(dupRate.status).toBe(409);
    expect(dupRate.body.code).toBe('ALREADY_RATED');
  });

  it('manages categories/kebeles, aggregates reports, settles farmer payouts, and exposes farmer summary', async () => {
    const mock = createAdminFeedbackMock();
    const app = createApp({ getSupabaseClient: () => mock.client });

    const custForbidden = await request(app)
      .get('/api/admin/reports')
      .set('Authorization', 'Bearer token:customer-1');
    expect(custForbidden.status).toBe(403);

    const catRes = await request(app)
      .post('/api/admin/categories')
      .set('Authorization', 'Bearer token:admin-1')
      .send({ name: 'Root Crops', slug: 'root-crops' });
    expect(catRes.status).toBe(201);

    const kebRes = await request(app)
      .post('/api/admin/kebeles')
      .set('Authorization', 'Bearer token:admin-1')
      .send({ name: 'Kebele 06', delivery_fee: 45 });
    expect(kebRes.status).toBe(201);

    const repRes = await request(app)
      .get('/api/admin/reports')
      .set('Authorization', 'Bearer token:admin-1');
    expect(repRes.status).toBe(200);
    expect(repRes.body.totalOrders).toBe(2);
    expect(repRes.body.totalDeliveredSales).toBe(230);
    expect(repRes.body.topProducts[0].name).toBe('Tomatoes');

    const setRes = await request(app)
      .post('/api/admin/settlements')
      .set('Authorization', 'Bearer token:admin-1')
      .send({
        farmer_id: mock.farmerId,
        period_start: '2026-12-01',
        period_end: '2026-12-31',
        platform_fee_percent: 5,
      });
    expect(setRes.status).toBe(201);
    expect(setRes.body.settlement.gross_amount).toBe(200);
    expect(setRes.body.settlement.platform_fee).toBe(10);
    expect(setRes.body.settlement.net_amount).toBe(190);

    const paySet = await request(app)
      .patch(`/api/admin/settlements/${setRes.body.settlement.id}/pay`)
      .set('Authorization', 'Bearer token:admin-1')
      .send({ reference_note: 'Paid via CBE transfer' });
    expect(paySet.status).toBe(200);
    expect(paySet.body.settlement.status).toBe('paid');
    expect(mock.auditLogs).toHaveLength(1);
    expect(mock.notifications).toHaveLength(1);

    const farmerSet = await request(app)
      .get('/api/farmer/settlements')
      .set(`Authorization`, `Bearer token:${mock.farmerId}`);
    expect(farmerSet.status).toBe(200);
    expect(farmerSet.body.summary.totalGrossSales).toBe(200);
    expect(farmerSet.body.summary.totalSettled).toBe(190);
  });
});
