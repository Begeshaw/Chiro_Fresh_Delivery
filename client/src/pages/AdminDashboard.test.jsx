import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import AdminDashboardPage from './AdminDashboardPage.jsx';
import FarmerSettlementsPage from './FarmerSettlementsPage.jsx';

describe('AdminDashboardPage & FarmerSettlementsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('AdminDashboardPage renders sales report metrics and order monitor', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/admin/reports')) {
        return {
          ok: true,
          json: async () => ({
            totalOrders: 12,
            totalDeliveredSales: 1450,
            topProducts: [{ name: 'Chiro Tomatoes', quantity: 20, revenue: 900 }],
            demandByKebele: [{ kebele: 'Kebele 01', count: 7 }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          orders: [
            {
              id: 'ord-99',
              order_number: 'CFD-20261211-9999',
              status: 'delivered',
              total_amount: 230,
              customer: { full_name: 'Bontu' },
              farmer: { farm_name: 'Oda Farm' },
              kebele: { name: 'Kebele 01' },
            },
          ],
        }),
      };
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboardPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('1450.00 ETB')).toBeInTheDocument();
    expect(screen.getAllByText('Chiro Tomatoes').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('CFD-20261211-9999')).toBeInTheDocument();
  });

  it('FarmerSettlementsPage displays sales summary and payout records', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        summary: {
          deliveredOrdersCount: 4,
          totalGrossSales: 800,
          totalSettled: 760,
        },
        settlements: [
          {
            id: 'set-1',
            period_start: '2026-12-01',
            period_end: '2026-12-10',
            gross_amount: 800,
            platform_fee: 40,
            net_amount: 760,
            status: 'paid',
          },
        ],
      }),
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <FarmerSettlementsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('800.00 ETB')).toBeInTheDocument();
    expect(screen.getByText('2026-12-01 → 2026-12-10')).toBeInTheDocument();
    expect(screen.getByText('paid')).toBeInTheDocument();
  });
});
