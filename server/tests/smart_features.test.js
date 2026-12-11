import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

function createSmartFeaturesMock() {
  const profiles = new Map([
    ['customer-1', { id: 'customer-1', full_name: 'Customer', role: 'customer', approval_status: 'approved' }],
  ]);

  const products = [
    { name: 'Tomatoes', unit: 'kg', price: 40, stock_qty: 10, is_active: true, category: { name: 'Vegetables' } },
    { name: 'Tomatoes', unit: 'kg', price: 50, stock_qty: 5, is_active: true, category: { name: 'Vegetables' } },
    { name: 'Tomatoes', unit: 'kg', price: 99, stock_qty: 0, is_active: true, category: { name: 'Vegetables' } },
  ];
  const favorites = [];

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

      if (table === 'products') {
        const b = {
          select() { return b; },
          eq() { return b; },
          gt() { return b; },
          then(resolve, reject) {
            const rows = products.filter((p) => p.is_active && p.stock_qty > 0);
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      if (table === 'favorites') {
        const state = { filters: {}, isDelete: false, upsertRow: null };
        const b = {
          select() { return b; },
          eq(c, v) { state.filters[c] = v; return b; },
          order() { return b; },
          upsert(row) { state.upsertRow = row; return b; },
          delete() { state.isDelete = true; return b; },
          async single() {
            const existing = favorites.find(
              (f) => f.customer_id === state.upsertRow.customer_id && f.product_id === state.upsertRow.product_id
            );
            if (existing) return { data: existing, error: null };
            const created = { id: `fav-${favorites.length + 1}`, ...state.upsertRow };
            favorites.push(created);
            return { data: created, error: null };
          },
          then(resolve, reject) {
            if (state.isDelete) {
              const idx = favorites.findIndex(
                (f) => f.customer_id === state.filters.customer_id && f.product_id === state.filters.product_id
              );
              if (idx >= 0) favorites.splice(idx, 1);
              return Promise.resolve({ error: null }).then(resolve, reject);
            }
            const rows = favorites.filter((f) => f.customer_id === state.filters.customer_id);
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          },
        };
        return b;
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };

  return { client };
}

describe('Smart Features API (Market Price Board & Favorites)', () => {
  it('computes min, avg, and max price per product while ignoring sold-out stock', async () => {
    const mock = createSmartFeaturesMock();
    const app = createApp({
      getSupabaseClient: () => mock.client,
      isSupabaseConfigured: () => true,
    });

    const res = await request(app).get('/api/products/market-prices');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].min_price).toBe(40);
    expect(res.body.items[0].avg_price).toBe(45);
    expect(res.body.items[0].max_price).toBe(50);
    expect(res.body.items[0].listings_count).toBe(2);
  });

  it('allows customers to add, list, and remove favorite products', async () => {
    const mock = createSmartFeaturesMock();
    const app = createApp({ getSupabaseClient: () => mock.client });
    const productId = '11111111-1111-4111-8111-111111111111';

    const addRes = await request(app)
      .post('/api/favorites')
      .set('Authorization', 'Bearer token:customer-1')
      .send({ product_id: productId });
    expect(addRes.status).toBe(201);

    const listRes = await request(app)
      .get('/api/favorites')
      .set('Authorization', 'Bearer token:customer-1');
    expect(listRes.status).toBe(200);
    expect(listRes.body.favorites).toHaveLength(1);

    const delRes = await request(app)
      .delete(`/api/favorites/${productId}`)
      .set('Authorization', 'Bearer token:customer-1');
    expect(delRes.status).toBe(200);
  });
});
