import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import '../i18n.js';
import { ProductCard } from '../components/ProductCard.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { CartProvider } from '../context/CartContext.jsx';
import CartPage from './CartPage.jsx';

describe('Cart & Single-Farmer Guard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('warns when adding a product from a second farmer and allows replacing the cart', async () => {
    const user = userEvent.setup();
    const tomato = {
      id: 'prod-1',
      farmer_id: 'farmer-1',
      name: 'Chiro Tomatoes',
      unit: 'kg',
      price: 45,
      stock_qty: 10,
      harvest_date: '2026-12-11',
      farmer: { farm_name: 'Oda Farm' },
    };
    const mango = {
      id: 'prod-2',
      farmer_id: 'farmer-2',
      name: 'Hararghe Mangoes',
      unit: 'kg',
      price: 70,
      stock_qty: 8,
      harvest_date: '2026-12-11',
      farmer: { farm_name: 'Burqa Farm' },
    };

    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <ProductCard product={tomato} />
            <ProductCard product={mango} />
            <CartPage />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    const addButtons = screen.getAllByRole('button', { name: /Add to cart/i });
    await user.click(addButtons[0]);
    expect(screen.getByText(/Ordering from:/i)).toBeInTheDocument();

    await user.click(addButtons[1]);
    expect(
      screen.getByText(/One order holds products from one farmer only/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Replace cart/i }));
    expect(screen.getByText('Burqa Farm', { selector: 'strong' })).toBeInTheDocument();
  });
});
