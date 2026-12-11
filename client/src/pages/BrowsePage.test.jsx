import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import { CartProvider } from '../context/CartContext.jsx';
import BrowsePage from './BrowsePage.jsx';

describe('BrowsePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders products from API and filters on search submit', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/categories')) {
        return {
          ok: true,
          json: async () => ({
            categories: [{ id: 'cat-1', name: 'Vegetables' }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          products: [
            {
              id: 'p-1',
              name: 'Fresh Red Tomatoes',
              price: 45,
              unit: 'kg',
              stock_qty: 20,
              harvest_date: '2026-12-11',
              farmer: { farm_name: 'Oda Farm' },
              category: { name: 'Vegetables' },
            },
          ],
          pagination: { page: 1, totalPages: 1, total: 1 },
        }),
      };
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <BrowsePage />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Fresh Red Tomatoes')).toBeInTheDocument();
    expect(screen.getByText(/Oda Farm/i)).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search tomatoes/i);
    await user.type(searchInput, 'Onions');
    await user.click(screen.getByRole('button', { name: /^Search$/i }));

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('q=Onions'),
      expect.any(Object)
    );
  });

  it('renders error state with retry button when products fail to load', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/categories')) {
        return { ok: true, json: async () => ({ categories: [] }) };
      }
      throw new Error('Failed to load catalogue');
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <BrowsePage />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Failed to load catalogue/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
  });
});
