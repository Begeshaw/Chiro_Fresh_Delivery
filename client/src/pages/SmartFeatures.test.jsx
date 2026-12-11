import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n.js';
import { AdminCharts } from '../components/AdminCharts.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { CartProvider } from '../context/CartContext.jsx';
import FarmerProductsPage from './FarmerProductsPage.jsx';
import MarketBoardPage from './MarketBoardPage.jsx';

describe('Smart Features UI (Freshness, Low-Stock Alert, Market Board, Admin Charts)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('ProductCard shows "Harvested today" freshness label', () => {
    const today = new Date().toISOString().slice(0, 10);
    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <ProductCard
              product={{
                id: 'p-fresh',
                farmer_id: 'f-1',
                name: 'Fresh Kale',
                unit: 'bunch',
                price: 20,
                stock_qty: 10,
                harvest_date: today,
                farmer: { farm_name: 'Oda Farm' },
              }}
            />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('Harvested today')).toBeInTheDocument();
  });

  it('MarketBoardPage renders lowest, average, and highest market prices', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        date: '2026-12-11',
        items: [
          {
            product_name: 'Tomatoes',
            unit: 'kg',
            category: { name: 'Vegetables' },
            min_price: 40,
            avg_price: 45,
            max_price: 50,
          },
        ],
      }),
    });

    render(
      <MemoryRouter>
        <MarketBoardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/40\.00 ETB/i)).toBeInTheDocument();
    expect(screen.getByText(/45\.00 ETB/i)).toBeInTheDocument();
    expect(screen.getByText(/50\.00 ETB/i)).toBeInTheDocument();
  });

  it('FarmerProductsPage displays low-stock alert when stock <= threshold', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/categories')) {
        return { ok: true, json: async () => ({ categories: [{ id: 'c1', name: 'Vegetables' }] }) };
      }
      return {
        ok: true,
        json: async () => ({
          products: [
            {
              id: 'p-low',
              name: 'Green Chili',
              category_id: 'c1',
              unit: 'kg',
              price: 80,
              stock_qty: 2,
              low_stock_threshold: 5,
              harvest_date: '2026-12-11',
              is_active: true,
            },
          ],
        }),
      };
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <FarmerProductsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Low-stock alert/i)).toBeInTheDocument();
    expect(screen.getByText('Low stock')).toBeInTheDocument();
  });

  it('AdminCharts renders all four report charts cleanly', () => {
    render(
      <AdminCharts
        reports={{
          statusCounts: { delivered: 4, pending: 2 },
          salesByDay: [{ date: '2026-12-11', sales: 540 }],
          topProducts: [{ name: 'Tomatoes', revenue: 300 }],
          demandByKebele: [{ kebele: 'Kebele 01', count: 5 }],
        }}
      />
    );

    expect(screen.getByText('Orders by status')).toBeInTheDocument();
    expect(screen.getByText('Delivered sales by day')).toBeInTheDocument();
    expect(screen.getByText('Top products by revenue')).toBeInTheDocument();
    expect(screen.getByText('Demand by kebele')).toBeInTheDocument();
    expect(screen.getByText('Kebele 01')).toBeInTheDocument();
  });
});
