import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

function createProductMockSupabase() {
  const profiles = new Map([
    [
      'farmer-approved',
      { id: 'farmer-approved', full_name: 'Approved Farmer', role: 'farmer', approval_status: 'approved' },
    ],
    [
      'farmer-other',
      { id: 'farmer-other', full_name: 'Other Farmer', role: 'farmer', approval_status: 'approved' },
    ],
    [
      'farmer-pending',
      { id: 'farmer-pending', full_name: 'Pending Farmer', role: 'farmer', approval_status: 'pending' },
    ],
    [
      'customer-1',
      { id: 'customer-1', full_name: 'Customer', role: 'customer', approval_status: 'approved' },
    ],
  ]);

  const products = new Map([
    [
      'prod-1',
      {
        id: 'prod-1',
        farmer_id: 'farmer-approved',
        category_id: '22222222-2222-4222-8222-222222222201',
        name: 'Chiro Tomatoes',
        description: 'Fresh tomatoes',
        unit: 'kg',
        price: 45,
        stock_qty: 12,
        low_stock_threshold: 5,
        harvest_date: '2026-12-11',
        is_active: true,
        created_at: '2026-12-11T10:00:00Z',
      },
    ],
    [
      'prod-soldout',
      {
        id: 'prod-soldout',
        farmer_id: 'farmer-approved',
        category_id: '22222222-2222-4222-8222-222222222201',
        name: 'Sold Out Kale',
        description: 'Out of stock',
        unit: 'bunch',
        price: 20,
        stock_qty: 0,
        low_stock_threshold: 3,
        harvest_date: '2026-12-10',
        is_active: true,
        created_at: '2026-12-10T10:00:00Z',
      },
    ],
  ]);

  const client = {
    auth: {
      async getUser(token) {
        const id = token.replace('token:', '');
        const p = profiles.get(id);
        return p ? { data: { user: { id, email: `${id}@test.local` } }, error: null } : { data: { user: null }, error: { message: 'Invalid' } };
      },
    },
    storage: {
      from() {
        return {
          async createSignedUploadUrl(path) {
            return { data: { signedUrl: `https://storage.test/upload/${path}`, token: 'tok-123' }, error: null };
          },
          getPublicUrl(path) {
            return { data: { publicUrl: `https://storage.test/public/${path}` } };
          },
        };
      },
    },
    from(table) {
      if (table === 'profiles') {
        let filterId = null;
        const b = {
          select() { return b; },
          eq(col, val) { if (col === 'id') filterId = val; return b; },
          async single() {
            const p = profiles.get(filterId);
            return p ? { data: p, error: null } : { data: null, error: { message: 'Not found' } };
          },
        };
        return b;
      }

      if (table === 'products') {
        const state = {
          filters: {},
          gt: {},
          orExpr: null,
          insertData: null,
          updateData: null,
          isDelete: false,
        };

        const applyFilters = () => {
          let rows = Array.from(products.values());
          for (const [k, v] of Object.entries(state.filters)) {
            rows = rows.filter((r) => r[k] === v);
          }
          for (const [k, v] of Object.entries(state.gt)) {
            rows = rows.filter((r) => r[k] > v);
          }
          if (state.orExpr) {
            const match = state.orExpr.match(/ilike\.%([^%]+)%/);
            if (match) {
              const term = match[1].toLowerCase();
              rows = rows.filter(
                (r) =>
                  r.name.toLowerCase().includes(term) ||
                  (r.description || '').toLowerCase().includes(term)
              );
            }
          }
          return rows;
        };

        const b = {
          select() { return b; },
          eq(col, val) { state.filters[col] = val; return b; },
          gt(col, val) { state.gt[col] = val; return b; },
          or(expr) { state.orExpr = expr; return b; },
          order() { return b; },
          range(from, to) {
            state.range = [from, to];
            return b;
          },
          insert(payload) {
            state.insertData = payload;
            return b;
          },
          update(payload) {
            state.updateData = payload;
            return b;
          },
          delete() {
            state.isDelete = true;
            return b;
          },
          then(resolve, reject) {
            if (state.isDelete) {
              const rows = applyFilters();
              for (const r of rows) products.delete(r.id);
              return Promise.resolve({ error: null }).then(resolve, reject);
            }
            const rows = applyFilters();
            const sliced = state.range ? rows.slice(state.range[0], state.range[1] + 1) : rows;
            return Promise.resolve({ data: sliced, count: rows.length, error: null }).then(
              resolve,
              reject
            );
          },
          async single() {
            if (state.insertData) {
              const id = `prod-${products.size + 1}`;
              const created = { id, ...state.insertData };
              products.set(id, created);
              return { data: created, error: null };
            }
            if (state.updateData) {
              const existing = products.get(state.filters.id);
              if (!existing) return { data: null, error: { message: 'Not found' } };
              const updated = { ...existing, ...state.updateData };
              products.set(existing.id, updated);
              return { data: updated, error: null };
            }
            const rows = applyFilters();
            return rows[0] ? { data: rows[0], error: null } : { data: null, error: { message: 'Not found' } };
          },
        };
        return b;
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };

  return { client, products };
}

describe('Products Catalogue, Farmer CRUD & Image Upload API', () => {
  it('lists active in-stock products publicly and hides sold-out products', async () => {
    const mock = createProductMockSupabase();
    const app = createApp({
      getSupabaseClient: () => mock.client,
      isSupabaseConfigured: () => true,
    });

    const res = await request(app).get('/api/products?q=Tomatoes');
    expect(res.status).toBe(200);
    expect(res.body.products).toHaveLength(1);
    expect(res.body.products[0].name).toBe('Chiro Tomatoes');

    const allRes = await request(app).get('/api/products');
    expect(allRes.status).toBe(200);
    expect(allRes.body.products.some((p) => p.id === 'prod-soldout')).toBe(false);
  });

  it('blocks unapproved farmers and customers from managing products', async () => {
    const mock = createProductMockSupabase();
    const app = createApp({
      getSupabaseClient: () => mock.client,
      isSupabaseConfigured: () => true,
    });

    const pendingRes = await request(app)
      .post('/api/farmer/products')
      .set('Authorization', 'Bearer token:farmer-pending')
      .send({
        category_id: '22222222-2222-4222-8222-222222222201',
        name: 'Carrots',
        unit: 'kg',
        price: 35,
        stock_qty: 20,
      });
    expect(pendingRes.status).toBe(403);

    const custRes = await request(app)
      .get('/api/farmer/products')
      .set('Authorization', 'Bearer token:customer-1');
    expect(custRes.status).toBe(403);
  });

  it('lets approved farmers create and update their own products, and blocks editing others', async () => {
    const mock = createProductMockSupabase();
    const app = createApp({
      getSupabaseClient: () => mock.client,
      isSupabaseConfigured: () => true,
    });

    const createRes = await request(app)
      .post('/api/farmer/products')
      .set('Authorization', 'Bearer token:farmer-approved')
      .send({
        category_id: '22222222-2222-4222-8222-222222222201',
        name: 'Organic Potatoes',
        unit: 'kg',
        price: 40,
        stock_qty: 50,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.product.farmer_id).toBe('farmer-approved');

    const otherEdit = await request(app)
      .patch('/api/farmer/products/prod-1')
      .set('Authorization', 'Bearer token:farmer-other')
      .send({ price: 99 });
    expect(otherEdit.status).toBe(403);

    const ownEdit = await request(app)
      .patch('/api/farmer/products/prod-1')
      .set('Authorization', 'Bearer token:farmer-approved')
      .send({ price: 48 });
    expect(ownEdit.status).toBe(200);
    expect(ownEdit.body.product.price).toBe(48);
  });

  it('validates image upload type (JPG/PNG/WebP) and max size (2 MB) on signed upload URL endpoint', async () => {
    const mock = createProductMockSupabase();
    const app = createApp({
      getSupabaseClient: () => mock.client,
      isSupabaseConfigured: () => true,
    });

    const badMime = await request(app)
      .post('/api/farmer/products/upload-url')
      .set('Authorization', 'Bearer token:farmer-approved')
      .send({ mime_type: 'application/pdf', file_size: 100000 });
    expect(badMime.status).toBe(400);

    const tooBig = await request(app)
      .post('/api/farmer/products/upload-url')
      .set('Authorization', 'Bearer token:farmer-approved')
      .send({ mime_type: 'image/jpeg', file_size: 3 * 1024 * 1024 });
    expect(tooBig.status).toBe(400);

    const valid = await request(app)
      .post('/api/farmer/products/upload-url')
      .set('Authorization', 'Bearer token:farmer-approved')
      .send({ mime_type: 'image/webp', file_size: 450000 });
    expect(valid.status).toBe(200);
    expect(valid.body.uploadUrl).toContain('https://storage.test/upload/farmer-approved/');
    expect(valid.body.publicUrl).toContain('https://storage.test/public/farmer-approved/');
  });
});
