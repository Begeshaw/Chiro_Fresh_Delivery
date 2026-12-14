import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function createRbacMatrixMock() {
  const profiles = new Map([
    ['customer-1', { id: 'customer-1', full_name: 'Customer', role: 'customer', approval_status: 'approved' }],
    ['farmer-pending', { id: 'farmer-pending', full_name: 'Pending Farmer', role: 'farmer', approval_status: 'pending' }],
    ['farmer-approved', { id: 'farmer-approved', full_name: 'Approved Farmer', role: 'farmer', approval_status: 'approved' }],
    ['driver-pending', { id: 'driver-pending', full_name: 'Pending Driver', role: 'delivery', approval_status: 'pending' }],
    ['driver-approved', { id: 'driver-approved', full_name: 'Approved Driver', role: 'delivery', approval_status: 'approved' }],
  ]);

  const client = {
    auth: {
      async getUser(token) {
        const id = token.replace('token:', '');
        const p = profiles.get(id);
        return p
          ? { data: { user: { id, email: `${id}@test.local` } }, error: null }
          : { data: { user: null }, error: { message: 'Invalid token' } };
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
      throw new Error(`Unexpected DB query to ${table} on unauthorized request`);
    },
  };

  return client;
}

describe('Phase 10 Security, RBAC Denial Matrix & RLS Policy Coverage', () => {
  const protectedEndpoints = [
    { method: 'get', path: '/api/auth/me', allowed: ['customer-1', 'farmer-pending', 'farmer-approved', 'driver-pending', 'driver-approved'] },
    { method: 'get', path: '/api/orders', allowed: ['customer-1'] },
    { method: 'get', path: '/api/favorites', allowed: ['customer-1'] },
    { method: 'get', path: '/api/farmer/products', allowed: ['farmer-approved'] },
    { method: 'get', path: '/api/farmer/orders', allowed: ['farmer-approved'] },
    { method: 'get', path: '/api/farmer/settlements', allowed: ['farmer-approved'] },
    { method: 'get', path: '/api/driver/deliveries', allowed: ['driver-approved'] },
    { method: 'get', path: '/api/admin/users', allowed: [] },
    { method: 'get', path: '/api/admin/reports', allowed: [] },
    { method: 'get', path: '/api/admin/settlements', allowed: [] },
    { method: 'get', path: '/api/admin/deliveries/ready-orders', allowed: [] },
  ];

  it('rejects unauthenticated requests with 401 across all protected routes', async () => {
    const client = createRbacMatrixMock();
    const app = createApp({ getSupabaseClient: () => client });

    for (const ep of protectedEndpoints) {
      const res = await request(app)[ep.method](ep.path);
      expect(res.status).toBe(401);
    }
  });

  it('denies cross-role and unapproved access with 403 across role-protected routes', async () => {
    const client = createRbacMatrixMock();
    const app = createApp({ getSupabaseClient: () => client });
    const actors = ['customer-1', 'farmer-pending', 'farmer-approved', 'driver-pending', 'driver-approved'];

    for (const ep of protectedEndpoints) {
      for (const actor of actors) {
        if (ep.allowed.includes(actor)) continue;
        const res = await request(app)
          [ep.method](ep.path)
          .set('Authorization', `Bearer token:${actor}`);
        expect(res.status).toBe(403);
      }
    }
  });

  it('verifies RLS policies in SQL deny direct client tampering on orders, payments, wallet, and admin tables', () => {
    const rlsSql = fs.readFileSync(
      path.resolve(__dirname, '../../supabase/migrations/0003_rls_policies.sql'),
      'utf8'
    );
    const rulesSql = fs.readFileSync(
      path.resolve(__dirname, '../../supabase/migrations/0002_business_rules_and_functions.sql'),
      'utf8'
    );

    // No authenticated INSERT/UPDATE/DELETE policies on orders, order_items, payments, wallet_entries, deliveries, audit_logs
    expect(rlsSql).not.toMatch(/CREATE POLICY.*ON public\.orders\s+FOR (INSERT|UPDATE|DELETE|ALL)/i);
    expect(rlsSql).not.toMatch(/CREATE POLICY.*ON public\.wallet_entries\s+FOR (INSERT|UPDATE|DELETE|ALL)/i);
    expect(rlsSql).not.toMatch(/CREATE POLICY.*ON public\.payments\s+FOR (INSERT|UPDATE|DELETE|ALL)/i);
    expect(rlsSql).not.toMatch(/CREATE POLICY.*ON public\.audit_logs\s+FOR (INSERT|UPDATE|DELETE|ALL)/i);

    // Privilege escalation & append-only triggers exist
    expect(rulesSql).toMatch(/trg_profiles_guard_escalation/i);
    expect(rulesSql).toMatch(/trg_wallet_append_only/i);
  });
});
