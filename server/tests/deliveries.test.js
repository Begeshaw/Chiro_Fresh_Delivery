import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

function createDeliveryMockSupabase() {
  const profiles = new Map([
    ['admin-1', { id: 'admin-1', full_name: 'Admin', role: 'admin', approval_status: 'approved' }],
    ['11111111-1111-4111-8111-111111111111', { id: '11111111-1111-4111-8111-111111111111', full_name: 'Busy Driver', role: 'delivery', approval_status: 'approved', is_available: true, vehicle_type: 'Bajaj' }],
    ['22222222-2222-4222-8222-222222222222', { id: '22222222-2222-4222-8222-222222222222', full_name: 'Free Driver', role: 'delivery', approval_status: 'approved', is_available: true, vehicle_type: 'Motorcycle' }],
    ['customer-1', { id: 'customer-1', full_name: 'Customer', role: 'customer', approval_status: 'approved' }],
  ]);

  const orders = new Map([
    [
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        order_number: 'CFD-UNPAID',
        customer_id: 'customer-1',
        farmer_id: 'farmer-1',
        status: 'confirmed',
        payment_method: 'chapa',
        payment_status: 'unpaid',
        delivery_fee: 30,
        total_amount: 130,
        delivery_address: 'Kebele 01',
        delivery_code: '654321',
      },
    ],
    [
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
        order_number: 'CFD-COD',
        customer_id: 'customer-1',
        farmer_id: 'farmer-1',
        status: 'confirmed',
        payment_method: 'cod',
        payment_status: 'unpaid',
        delivery_fee: 30,
        total_amount: 130,
        delivery_address: 'Kebele 02',
        delivery_code: '123456',
      },
    ],
    [
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
        order_number: 'CFD-PAID',
        customer_id: 'customer-1',
        farmer_id: 'farmer-1',
        status: 'confirmed',
        payment_method: 'wallet',
        payment_status: 'paid',
        delivery_fee: 35,
        total_amount: 200,
        delivery_address: 'Kebele 03',
        delivery_code: '999888',
      },
    ],
  ]);

  const deliveries = [
    {
      id: 'del-existing',
      order_id: 'existing-order',
      driver_id: '11111111-1111-4111-8111-111111111111',
      status: 'assigned',
      driver_earning: 25,
    },
  ];
  const notifications = [];
  const restoredOrders = [];
  const walletRefunds = [];

  const client = {
    auth: {
      async getUser(token) {
        const id = token.replace('token:', '');
        const p = profiles.get(id);
        return p ? { data: { user: { id, email: `${id}@test.local` } }, error: null } : { data: { user: null }, error: { message: 'Invalid' } };
      },
    },
    async rpc(fnName, params) {
      if (fnName === 'restore_order_stock') {
        restoredOrders.push(params.p_order_id);
        return { data: null, error: null };
      }
      if (fnName === 'record_wallet_entry') {
        walletRefunds.push(params);
        return { data: params, error: null };
      }
      throw new Error(`Unexpected RPC ${fnName}`);
    },
    from(table) {
      if (table === 'profiles') {
        const state = { filters: {} };
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          async single() {
            const p = profiles.get(state.filters.id);
            return p ? { data: p, error: null } : { data: null, error: { message: 'Not found' } };
          },
          then(resolve, reject) {
            let rows = Array.from(profiles.values());
            for (const [k, v] of Object.entries(state.filters)) {
              rows = rows.filter((r) => r[k] === v);
            }
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'orders') {
        const state = { filters: {}, updateData: null };
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          order() { return b; },
          async single() {
            const ord = orders.get(state.filters.id);
            if (!ord) return { data: null, error: { message: 'Not found' } };
            if (state.updateData) Object.assign(ord, state.updateData);
            return { data: ord, error: null };
          },
          update(payload) { state.updateData = payload; return b; },
          then(resolve, reject) {
            let rows = Array.from(orders.values());
            for (const [k, v] of Object.entries(state.filters)) {
              rows = rows.filter((r) => r[k] === v);
            }
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'deliveries') {
        const state = { filters: {}, inFilter: null, insertRow: null, updateData: null };
        const apply = () => {
          let rows = deliveries;
          for (const [k, v] of Object.entries(state.filters)) {
            rows = rows.filter((r) => r[k] === v);
          }
          if (state.inFilter) {
            rows = rows.filter((r) => state.inFilter.vals.includes(r[state.inFilter.col]));
          }
          return rows;
        };
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          in(c, vals) { state.inFilter = { col: c, vals }; return b; },
          order() { return b; },
          insert(row) { state.insertRow = row; return b; },
          update(payload) { state.updateData = payload; return b; },
          async single() {
            if (state.insertRow) {
              const created = { id: `del-${deliveries.length + 1}`, assigned_at: new Date().toISOString(), ...state.insertRow };
              deliveries.push(created);
              return { data: created, error: null };
            }
            const found = apply()[0];
            if (!found) return { data: null, error: { message: 'Not found' } };
            if (state.updateData) Object.assign(found, state.updateData);
            return { data: found, error: null };
          },
          then(resolve, reject) {
            return Promise.resolve({ data: apply(), error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'notifications') {
        const state = { filters: {}, updateData: null };
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          order() { return b; },
          limit() { return b; },
          update(payload) { state.updateData = payload; return b; },
          async insert(rows) {
            const list = Array.isArray(rows) ? rows : [rows];
            list.forEach((r) =>
              notifications.push({ id: `notif-${notifications.length + 1}`, is_read: false, created_at: new Date().toISOString(), ...r })
            );
            return { error: null };
          },
          async single() {
            const n = notifications.find((x) => x.id === state.filters.id && x.user_id === state.filters.user_id);
            if (!n) return { data: null, error: { message: 'Not found' } };
            if (state.updateData) Object.assign(n, state.updateData);
            return { data: n, error: null };
          },
          then(resolve, reject) {
            const rows = notifications.filter((x) => x.user_id === state.filters.user_id);
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };

  return { client, orders, deliveries, notifications, restoredOrders, walletRefunds };
}

describe('Delivery Assignment, 6-Digit Code, Failure Refunds & Notifications API', () => {
  const busyDriverId = '11111111-1111-4111-8111-111111111111';
  const freeDriverId = '22222222-2222-4222-8222-222222222222';
  const unpaidOrderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  const codOrderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  const paidOrderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';

  it('ranks suggested driver with fewest active deliveries and blocks assigning unpaid online orders', async () => {
    const mock = createDeliveryMockSupabase();
    const app = createApp({ getSupabaseClient: () => mock.client });

    const drvRes = await request(app)
      .get('/api/admin/deliveries/suggested-drivers')
      .set('Authorization', 'Bearer token:admin-1');
    expect(drvRes.status).toBe(200);
    expect(drvRes.body.drivers[0].id).toBe(freeDriverId);
    expect(drvRes.body.drivers[0].suggested).toBe(true);
    expect(drvRes.body.drivers[1].id).toBe(busyDriverId);

    const unpaidAssign = await request(app)
      .post('/api/admin/deliveries/assign')
      .set('Authorization', 'Bearer token:admin-1')
      .send({ order_id: unpaidOrderId, driver_id: freeDriverId });
    expect(unpaidAssign.status).toBe(400);
    expect(unpaidAssign.body.code).toBe('PAYMENT_REQUIRED_BEFORE_ASSIGNMENT');
  });

  it('requires valid 6-digit delivery code on COD delivery and collects payment', async () => {
    const mock = createDeliveryMockSupabase();
    const app = createApp({ getSupabaseClient: () => mock.client });

    const assignRes = await request(app)
      .post('/api/admin/deliveries/assign')
      .set('Authorization', 'Bearer token:admin-1')
      .send({ order_id: codOrderId, driver_id: freeDriverId });
    expect(assignRes.status).toBe(201);

    const pickupRes = await request(app)
      .patch(`/api/driver/deliveries/${codOrderId}/pickup`)
      .set('Authorization', `Bearer token:${freeDriverId}`);
    expect(pickupRes.status).toBe(200);
    expect(pickupRes.body.order.status).toBe('picked_up');

    const badCode = await request(app)
      .patch(`/api/driver/deliveries/${codOrderId}/deliver`)
      .set('Authorization', `Bearer token:${freeDriverId}`)
      .send({ delivery_code: '000000' });
    expect(badCode.status).toBe(400);
    expect(badCode.body.code).toBe('INVALID_DELIVERY_CODE');

    const okDeliver = await request(app)
      .patch(`/api/driver/deliveries/${codOrderId}/deliver`)
      .set('Authorization', `Bearer token:${freeDriverId}`)
      .send({ delivery_code: '123456' });
    expect(okDeliver.status).toBe(200);
    expect(okDeliver.body.order.status).toBe('delivered');
    expect(okDeliver.body.order.payment_status).toBe('paid');

    // Notifications created for customer
    const notifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer token:customer-1');
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.notifications.length).toBeGreaterThanOrEqual(2);
    expect(notifRes.body.unreadCount).toBeGreaterThanOrEqual(2);
  });

  it('restores stock and refunds paid orders to wallet when a delivery fails', async () => {
    const mock = createDeliveryMockSupabase();
    const app = createApp({ getSupabaseClient: () => mock.client });

    await request(app)
      .post('/api/admin/deliveries/assign')
      .set('Authorization', 'Bearer token:admin-1')
      .send({ order_id: paidOrderId, driver_id: freeDriverId });

    const failRes = await request(app)
      .patch(`/api/driver/deliveries/${paidOrderId}/fail`)
      .set('Authorization', `Bearer token:${freeDriverId}`)
      .send({ failure_reason: 'Customer phone unreachable at gate' });

    expect(failRes.status).toBe(200);
    expect(failRes.body.order.status).toBe('failed');
    expect(failRes.body.order.payment_status).toBe('refunded');
    expect(mock.restoredOrders).toContain(paidOrderId);
    expect(mock.walletRefunds).toHaveLength(1);
    expect(mock.walletRefunds[0].p_entry_type).toBe('refund');
  });
});
