import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const supabaseDir = path.resolve(__dirname, '../../supabase');

const readMigration = (filename) =>
  fs.readFileSync(path.join(supabaseDir, 'migrations', filename), 'utf8');

describe('Phase 2 Database Migrations & Seed Verification', () => {
  const schemaSql = readMigration('0001_initial_schema.sql');
  const rulesSql = readMigration('0002_business_rules_and_functions.sql');
  const rlsSql = readMigration('0003_rls_policies.sql');
  const storageSql = readMigration('0004_storage_policies.sql');
  const seedSql = fs.readFileSync(path.join(supabaseDir, 'seed.sql'), 'utf8');

  const requiredTables = [
    'profiles',
    'categories',
    'products',
    'kebeles',
    'orders',
    'order_items',
    'payments',
    'wallet_entries',
    'deliveries',
    'settlements',
    'feedback',
    'favorites',
    'notifications',
    'audit_logs',
  ];

  it('creates all 14 required tables with UUID primary keys', () => {
    for (const table of requiredTables) {
      expect(schemaSql).toMatch(new RegExp(`CREATE TABLE public\\.${table}\\b`, 'i'));
    }
    expect(schemaSql).toMatch(/id uuid PRIMARY KEY/i);
  });

  it('enforces key constraints for orders, order_items, payments, and wallet_entries', () => {
    expect(schemaSql).toMatch(/idempotency_key text NOT NULL UNIQUE/i);
    expect(schemaSql).toMatch(/tx_ref text NOT NULL UNIQUE/i);
    expect(schemaSql).toMatch(/unit_price numeric\(10, 2\) NOT NULL CHECK \(unit_price > 0\)/i);
    expect(schemaSql).toMatch(/balance_after numeric\(12, 2\) NOT NULL CHECK \(balance_after >= 0\)/i);
    expect(schemaSql).toMatch(/delivery_code char\(6\) NOT NULL/i);
  });

  it('defines business rule triggers and atomic functions', () => {
    expect(rulesSql).toMatch(/CREATE OR REPLACE FUNCTION public\.handle_new_auth_user/i);
    expect(rulesSql).toMatch(/CREATE OR REPLACE FUNCTION public\.guard_profile_privilege_escalation/i);
    expect(rulesSql).toMatch(/CREATE OR REPLACE FUNCTION public\.enforce_single_farmer_order_item/i);
    expect(rulesSql).toMatch(/CREATE OR REPLACE FUNCTION public\.enforce_order_status_transition/i);
    expect(rulesSql).toMatch(/CREATE OR REPLACE FUNCTION public\.prevent_wallet_entry_mutation/i);
    expect(rulesSql).toMatch(/CREATE OR REPLACE FUNCTION public\.confirm_order_and_reserve_stock/i);
    expect(rulesSql).toMatch(/CREATE OR REPLACE FUNCTION public\.restore_order_stock/i);
    expect(rulesSql).toMatch(/CREATE OR REPLACE FUNCTION public\.record_wallet_entry/i);
  });

  it('enables RLS on every single table and restricts sensitive RPCs to service_role', () => {
    for (const table of requiredTables) {
      expect(rlsSql).toMatch(
        new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`, 'i')
      );
    }
    expect(rlsSql).toMatch(/REVOKE ALL ON FUNCTION public\.confirm_order_and_reserve_stock/i);
    expect(rlsSql).toMatch(/REVOKE ALL ON FUNCTION public\.record_wallet_entry/i);
    expect(rlsSql).toMatch(/GRANT EXECUTE ON FUNCTION public\.confirm_order_and_reserve_stock.*TO service_role/i);
  });

  it('restricts product-images storage bucket to JPG, PNG, WebP and 2 MB max', () => {
    expect(storageSql).toMatch(/2097152/);
    expect(storageSql).toMatch(/image\/jpeg/);
    expect(storageSql).toMatch(/image\/png/);
    expect(storageSql).toMatch(/image\/webp/);
  });

  it('labels seed.sql clearly as sample data', () => {
    expect(seedSql).toMatch(/\[SAMPLE DATA\]/);
  });
});
