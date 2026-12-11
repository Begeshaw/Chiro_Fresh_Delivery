import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

/**
 * Creates a lightweight in-memory Supabase mock for testing auth, RBAC, and approvals.
 */
function createMockSupabase(initialProfiles = {}) {
  const users = new Map();
  const profiles = new Map(Object.entries(initialProfiles));
  const auditLogs = [];
  const notifications = [];

  for (const [id, profile] of profiles.entries()) {
    users.set(id, { id, email: profile.email || `${id}@test.local` });
  }

  const client = {
    auth: {
      admin: {
        async createUser({ email, user_metadata }) {
          for (const existing of users.values()) {
            if (existing.email === email) {
              return { data: null, error: { message: 'User already registered' } };
            }
          }
          const id = `user-${users.size + 1}`;
          const role = ['farmer', 'delivery'].includes(user_metadata.role)
            ? user_metadata.role
            : 'customer';
          const approval_status = role === 'customer' ? 'approved' : 'pending';

          users.set(id, { id, email });
          profiles.set(id, {
            id,
            full_name: user_metadata.full_name,
            phone: user_metadata.phone,
            role,
            approval_status,
            kebele_id: null,
            farm_name: null,
            farm_location: null,
            vehicle_type: null,
            created_at: new Date().toISOString(),
          });
          return { data: { user: { id, email } }, error: null };
        },
      },
      async getUser(token) {
        if (!token.startsWith('token:')) {
          return { data: { user: null }, error: { message: 'Invalid token' } };
        }
        const userId = token.replace('token:', '');
        const user = users.get(userId);
        if (!user) {
          return { data: { user: null }, error: { message: 'User not found' } };
        }
        return { data: { user }, error: null };
      },
    },
    from(table) {
      if (table === 'profiles') {
        const state = { filters: {}, updatePayload: null };
        const builder = {
          select() {
            return builder;
          },
          order() {
            return builder;
          },
          range() {
            return builder;
          },
          eq(col, val) {
            state.filters[col] = val;
            return builder;
          },
          update(payload) {
            state.updatePayload = payload;
            return builder;
          },
          then(resolve, reject) {
            let rows = Array.from(profiles.values());
            if (state.filters.role) {
              rows = rows.filter((p) => p.role === state.filters.role);
            }
            if (state.filters.approval_status) {
              rows = rows.filter((p) => p.approval_status === state.filters.approval_status);
            }
            return Promise.resolve({ data: rows, count: rows.length, error: null }).then(
              resolve,
              reject
            );
          },
          async single() {
            const id = state.filters.id;
            const existing = profiles.get(id);
            if (!existing) {
              return { data: null, error: { message: 'Not found' } };
            }
            if (state.updatePayload) {
              const updated = { ...existing, ...state.updatePayload };
              profiles.set(id, updated);
              return { data: updated, error: null };
            }
            return { data: existing, error: null };
          },
        };
        return builder;
      }

      if (table === 'audit_logs') {
        return {
          async insert(row) {
            auditLogs.push(row);
            return { error: null };
          },
        };
      }

      if (table === 'notifications') {
        return {
          async insert(row) {
            notifications.push(row);
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };

  return { client, profiles, auditLogs, notifications };
}

describe('Auth, Role Protection, and Account Approval API', () => {
  const seedProfiles = {
    'admin-1': {
      id: 'admin-1',
      email: 'admin@chiro.local',
      full_name: 'Chiro Admin',
      phone: '+251911000001',
      role: 'admin',
      approval_status: 'approved',
    },
    'customer-1': {
      id: 'customer-1',
      email: 'cust@chiro.local',
      full_name: 'Customer One',
      phone: '+251911000002',
      role: 'customer',
      approval_status: 'approved',
    },
    'farmer-pending': {
      id: 'farmer-pending',
      email: 'farmer@chiro.local',
      full_name: 'Pending Farmer',
      phone: '+251911000003',
      role: 'farmer',
      approval_status: 'pending',
    },
    'suspended-1': {
      id: 'suspended-1',
      email: 'bad@chiro.local',
      full_name: 'Suspended User',
      phone: '+251911000004',
      role: 'customer',
      approval_status: 'suspended',
    },
  };

  it('forbids self-registration as admin', async () => {
    const mock = createMockSupabase(seedProfiles);
    const app = createApp({ getSupabaseClient: () => mock.client });

    const res = await request(app).post('/api/auth/register').send({
      email: 'hacker@chiro.local',
      password: 'Password123!',
      full_name: 'Fake Admin',
      phone: '+251911223344',
      role: 'admin',
    });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/cannot be self-registered/i);
  });

  it('registers customer as approved and farmer as pending approval', async () => {
    const mock = createMockSupabase(seedProfiles);
    const app = createApp({ getSupabaseClient: () => mock.client });

    const custRes = await request(app).post('/api/auth/register').send({
      email: 'newcust@chiro.local',
      password: 'Password123!',
      full_name: 'New Customer',
      phone: '+251911223345',
      role: 'customer',
    });
    expect(custRes.status).toBe(201);
    expect(custRes.body.user.role).toBe('customer');
    expect(custRes.body.user.approval_status).toBe('approved');

    const badFarmer = await request(app).post('/api/auth/register').send({
      email: 'nofarm@chiro.local',
      password: 'Password123!',
      full_name: 'Farmer Missing Farm',
      phone: '+251911223346',
      role: 'farmer',
    });
    expect(badFarmer.status).toBe(400);

    const farmerRes = await request(app).post('/api/auth/register').send({
      email: 'newfarmer@chiro.local',
      password: 'Password123!',
      full_name: 'New Farmer',
      phone: '+251911223347',
      role: 'farmer',
      farm_name: 'Oda Farm',
    });
    expect(farmerRes.status).toBe(201);
    expect(farmerRes.body.user.role).toBe('farmer');
    expect(farmerRes.body.user.approval_status).toBe('pending');
  });

  it('requires authentication for /api/auth/me and blocks suspended accounts', async () => {
    const mock = createMockSupabase(seedProfiles);
    const app = createApp({ getSupabaseClient: () => mock.client });

    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);

    const suspended = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer token:suspended-1');
    expect(suspended.status).toBe(403);
    expect(suspended.body.code).toBe('ACCOUNT_SUSPENDED');

    const pendingFarmer = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer token:farmer-pending');
    expect(pendingFarmer.status).toBe(200);
    expect(pendingFarmer.body.user.approval_status).toBe('pending');
  });

  it('strips role and approval_status on PATCH /api/auth/me so users cannot self-promote', async () => {
    const mock = createMockSupabase(seedProfiles);
    const app = createApp({ getSupabaseClient: () => mock.client });

    const res = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', 'Bearer token:customer-1')
      .send({
        full_name: 'Updated Name',
        role: 'admin',
        approval_status: 'approved',
      });

    expect(res.status).toBe(200);
    expect(res.body.user.full_name).toBe('Updated Name');
    expect(res.body.user.role).toBe('customer');
  });

  it('blocks non-admins from admin endpoints and lets admins approve pending accounts', async () => {
    const mock = createMockSupabase(seedProfiles);
    const app = createApp({ getSupabaseClient: () => mock.client });

    const custList = await request(app)
      .get('/api/admin/users')
      .set('Authorization', 'Bearer token:customer-1');
    expect(custList.status).toBe(403);

    const adminList = await request(app)
      .get('/api/admin/users?approval_status=pending')
      .set('Authorization', 'Bearer token:admin-1');
    expect(adminList.status).toBe(200);
    expect(adminList.body.users).toHaveLength(1);
    expect(adminList.body.users[0].id).toBe('farmer-pending');

    const selfChange = await request(app)
      .patch('/api/admin/users/admin-1/status')
      .set('Authorization', 'Bearer token:admin-1')
      .send({ approval_status: 'suspended' });
    expect(selfChange.status).toBe(400);

    const approveRes = await request(app)
      .patch('/api/admin/users/farmer-pending/status')
      .set('Authorization', 'Bearer token:admin-1')
      .send({ approval_status: 'approved' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.user.approval_status).toBe('approved');
    expect(mock.auditLogs).toHaveLength(1);
    expect(mock.notifications).toHaveLength(1);
  });

  it('returns active kebeles list without requiring login', async () => {
    const mock = createMockSupabase(seedProfiles);
    const app = createApp({
      getSupabaseClient: () => mock.client,
      isSupabaseConfigured: () => false,
    });

    const res = await request(app).get('/api/kebeles');
    expect(res.status).toBe(200);
    expect(res.body.kebeles.length).toBeGreaterThan(0);
    expect(res.body.kebeles[0]).toHaveProperty('delivery_fee');
  });
});
