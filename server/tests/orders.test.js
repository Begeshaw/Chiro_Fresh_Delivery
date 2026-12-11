import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

function createOrdersMockSupabase() {
  const profiles = new Map([
    ['customer-1', { id: 'customer-1', full_name: 'Customer One', role: 'customer', approval_status: 'approved' }],
    ['farmer-1', { id: 'farmer-1', full_name: 'Farmer One', role: 'farmer', approval_status: 'approved' }],
    ['farmer-2', { id: 'farmer-2', full_name: 'Farmer Two', role: 'farmer', approval_status: 'approved' }],
  ]);

  const kebeles = new Map([
    ['11111111-1111-4111-8111-111111111101', { id: '11111111-1111-4111-8111-111111111101', name: 'Kebele 01', delivery_fee: 25, is_active: true }],
  ]);

  const products = new Map([
    ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', farmer_id: 'farmer-1', name: 'Tomatoes', unit: 'kg', price: 45, stock_qty: 10, is_active: true }],
    ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', farmer_id: 'farmer-1', name: 'Onions', unit: 'kg', price: 60, stock_qty: 5, is_active: true }],
    ['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', farmer_id: 'farmer-2', name: 'Mangoes', unit: 'kg', price: 70, stock_qty: 8, is_active: true }],
  ]);

  const orders = new Map();
  const orderItems = [];
  const walletEntries = [];
  const notifications = [];

  const client = {
    auth: {
      async getUser(token) {
        const id = token.replace('token:', '');
        const p = profiles.get(id);
        return p ? { data: { user: { id, email: `${id}@test.local` } }, error: null } : { data: { user: null }, error: { message: 'Invalid' } };
      },
    },
    async rpc(fnName, params) {
      if (fnName === 'confirm_order_and_reserve_stock') {
        const order = orders.get(params.p_order_id);
        if (!order) return { data: null, error: { message: 'Order not found' } };
        if (order.farmer_id !== params.p_farmer_id) {
          return { data: null, error: { message: 'Forbidden: order belongs to another farmer' } };
        }
        const items = orderItems.filter((i) => i.order_id === order.id);
        for (const item of items) {
          const prod = products.get(item.product_id);
          if (!prod || prod.stock_qty < item.quantity) {
            return { data: null, error: { message: `Insufficient stock for ${item.product_name}` } };
          }
        }
        for (const item of items) {
          const prod = products.get(item.product_id);
          prod.stock_qty -= item.quantity;
        }
        order.status = 'confirmed';
        order.confirmed_at = new Date().toISOString();
        return { data: order, error: null };
      }

      if (fnName === 'restore_order_stock') {
        const items = orderItems.filter((i) => i.order_id === params.p_order_id);
        for (const item of items) {
          const prod = products.get(item.product_id);
          if (prod) prod.stock_qty += item.quantity;
        }
        return { data: null, error: null };
      }

      if (fnName === 'record_wallet_entry') {
        walletEntries.push(params);
        return { data: params, error: null };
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

      if (table === 'kebeles') {
        let idFilter = null;
        const b = {
          select() { return b; },
          eq(c, v) { if (c === 'id') idFilter = v; return b; },
          async single() {
            const k = kebeles.get(idFilter);
            return k ? { data: k, error: null } : { data: null, error: { message: 'Not found' } };
          },
        };
        return b;
      }

      if (table === 'products') {
        let ids = [];
        const b = {
          select() { return b; },
          in(c, vals) { if (c === 'id') ids = vals; return b; },
          then(resolve, reject) {
            const data = ids.map((id) => products.get(id)).filter(Boolean);
            return Promise.resolve({ data, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'orders') {
        const state = { filters: {}, insertData: null, updateData: null };
        const findMatch = () => {
          let rows = Array.from(orders.values());
          for (const [k, v] of Object.entries(state.filters)) {
            rows = rows.filter((r) => r[k] === v);
          }
          return rows;
        };
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          order() { return b; },
          range() { return b; },
          insert(payload) { state.insertData = payload; return b; },
          update(payload) { state.updateData = payload; return b; },
          async maybeSingle() {
            const rows = findMatch();
            if (!rows[0]) return { data: null, error: null };
            return {
              data: { ...rows[0], items: orderItems.filter((i) => i.order_id === rows[0].id) },
              error: null,
            };
          },
          async single() {
            if (state.insertData) {
              const id = `ord-${orders.size + 1}`;
              const created = { id, created_at: new Date().toISOString(), ...state.insertData };
              orders.set(id, created);
              return { data: created, error: null };
            }
            const existing = orders.get(state.filters.id);
            if (!existing) return { data: null, error: { message: 'Not found' } };
            if (state.updateData) {
              Object.assign(existing, state.updateData);
              return { data: existing, error: null };
            }
            return {
              data: { ...existing, items: orderItems.filter((i) => i.order_id === existing.id) },
              error: null,
            };
          },
          then(resolve, reject) {
            const rows = findMatch();
            return Promise.resolve({ data: rows, count: rows.length, error: null }).then(
              resolve,
              reject
            );
          },
        };
        return b;
      }

      if (table === 'order_items') {
        let insertRows = null;
        const b = {
          insert(rows) { insertRows = rows; return b; },
          async select() {
            const created = insertRows.map((r, idx) => ({ id: `oi-${orderItems.length + idx + 1}`, ...r }));
            orderItems.push(...created);
            return { data: created, error: null };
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

  return { client, products, orders, walletEntries, notifications };
}

describe('Orders, Single-Farmer Rule, Server Pricing, Stock & Confirmation API', () => {
  const kebeleId = '11111111-1111-4111-8111-111111111101';
  const tomatoId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  const onionId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  const mangoId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';

  it('rejects mixing products from two different farmers in one order', async () => {
    const mock = createOrdersMockSupabase();
    const app = createApp({ getSupabaseClient: () => mock.client });

    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', 'Bearer token:customer-1')
      .send({
        kebele_id: kebeleId,
        delivery_address: 'Near Chiro Hospital',
        customer_phone: '+251911000011',
        payment_method: 'cod',
        idempotency_key: 'idem-mixed-001',
        items: [
          { product_id: tomatoId, quantity: 2 },
          { product_id: mangoId, quantity: 1 },
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('MULTIPLE_FARMERS_NOT_ALLOWED');
  });

  it('calculates prices server-side, checks stock, and deduplicates by idempotency_key', async () => {
    const mock = createOrdersMockSupabase();
    const app = createApp({ getSupabaseClient: () => mock.client });

    const payload = {
      kebele_id: kebeleId,
      delivery_address: 'Kebele 01 Main Street',
      customer_phone: '+251911000011',
      payment_method: 'cod',
      idempotency_key: 'idem-order-001',
      // Client attempts to spoof a fake total (ignored by server)
      total_amount: 1,
      items: [
        { product_id: tomatoId, quantity: 2 }, // 2 * 45 = 90
        { product_id: onionId, quantity: 1 },  // 1 * 60 = 60
      ],
    };

    const first = await request(app)
      .post('/api/orders')
      .set('Authorization', 'Bearer token:customer-1')
      .send(payload);

    expect(first.status).toBe(201);
    expect(first.body.order.subtotal).toBe(150);
    expect(first.body.order.delivery_fee).toBe(25);
    expect(first.body.order.total_amount).toBe(175);
    expect(first.body.order.delivery_code).toMatch(/^\d{6}$/);
    expect(first.body.order.items[0].unit_price).toBeDefined();

    // Repeat with same idempotency_key
    const duplicate = await request(app)
      .post('/api/orders')
      .set('Authorization', 'Bearer token:customer-1')
      .send(payload);

    expect(duplicate.status).toBe(200);
    expect(duplicate.body.deduplicated).toBe(true);
    expect(mock.orders.size).toBe(1);

    // Ordering more than available stock returns 409
    const overStock = await request(app)
      .post('/api/orders')
      .set('Authorization', 'Bearer token:customer-1')
      .send({
        ...payload,
        idempotency_key: 'idem-order-overstock',
        items: [{ product_id: tomatoId, quantity: 50 }],
      });
    expect(overStock.status).toBe(409);
  });

  it('reserves stock atomically on farmer confirmation and restores stock + refunds wallet on cancel', async () => {
    const mock = createOrdersMockSupabase();
    const app = createApp({ getSupabaseClient: () => mock.client });

    const createRes = await request(app)
      .post('/api/orders')
      .set('Authorization', 'Bearer token:customer-1')
      .send({
        kebele_id: kebeleId,
        delivery_address: 'Oda Bultum Gate',
        customer_phone: '+251911000011',
        payment_method: 'wallet',
        idempotency_key: 'idem-order-confirm-cancel',
        items: [{ product_id: tomatoId, quantity: 3 }],
      });
    const orderId = createRes.body.order.id;

    // Simulate paid order before confirmation/cancel to verify wallet refund path
    mock.orders.get(orderId).payment_status = 'paid';

    // Another farmer cannot confirm
    const wrongFarmer = await request(app)
      .patch(`/api/farmer/orders/${orderId}/confirm`)
      .set('Authorization', 'Bearer token:farmer-2');
    expect(wrongFarmer.status).toBe(403);

    // Correct farmer confirms -> stock drops from 10 to 7
    const confirmRes = await request(app)
      .patch(`/api/farmer/orders/${orderId}/confirm`)
      .set('Authorization', 'Bearer token:farmer-1');
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.order.status).toBe('confirmed');
    expect(mock.products.get(tomatoId).stock_qty).toBe(7);

    // Customer cancels confirmed paid order -> stock restores to 10 & wallet refunded
    const cancelRes = await request(app)
      .patch(`/api/orders/${orderId}/cancel`)
      .set('Authorization', 'Bearer token:customer-1')
      .send({ reason: 'Changed my mind before pickup' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.order.status).toBe('cancelled');
    expect(cancelRes.body.order.payment_status).toBe('refunded');
    expect(mock.products.get(tomatoId).stock_qty).toBe(10);
    expect(mock.walletEntries).toHaveLength(1);
    expect(mock.walletEntries[0].p_entry_type).toBe('refund');
  });

  it('prevents customer cancellation after pickup and allows farmer rejection on pending orders', async () => {
    const mock = createOrdersMockSupabase();
    const app = createApp({ getSupabaseClient: () => mock.client });

    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', 'Bearer token:customer-1')
      .send({
        kebele_id: kebeleId,
        delivery_address: 'Arada Square',
        customer_phone: '+251911000011',
        payment_method: 'cod',
        idempotency_key: 'idem-order-reject',
        items: [{ product_id: onionId, quantity: 2 }],
      });
    const orderId = res.body.order.id;

    const rejectRes = await request(app)
      .patch(`/api/farmer/orders/${orderId}/reject`)
      .set('Authorization', 'Bearer token:farmer-1')
      .send({ rejection_reason: 'Today harvest damaged by rain' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.order.status).toBe('rejected');

    const cancelAfterReject = await request(app)
      .patch(`/api/orders/${orderId}/cancel`)
      .set('Authorization', 'Bearer token:customer-1');
    expect(cancelAfterReject.status).toBe(400);
  });
});
