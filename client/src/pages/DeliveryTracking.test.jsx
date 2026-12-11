import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n.js';
import { OrderTimeline } from '../components/OrderTimeline.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import DriverDeliveriesPage from './DriverDeliveriesPage.jsx';

describe('OrderTimeline & DriverDeliveriesPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('OrderTimeline displays progress steps and handles failed/cancelled orders', () => {
    const { rerender } = render(<OrderTimeline status="picked_up" />);
    expect(screen.getByText('Picked up')).toBeInTheDocument();
    expect(screen.getByText('Delivered')).toBeInTheDocument();

    rerender(<OrderTimeline status="failed" />);
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText(/ended before delivery/i)).toBeInTheDocument();
  });

  it('DriverDeliveriesPage renders earnings and validates 6-digit delivery code submission', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        deliveries: [
          {
            id: 'del-1',
            order_id: 'ord-1',
            status: 'picked_up',
            driver_earning: 35,
            order: {
              id: 'ord-1',
              order_number: 'CFD-20261211-8888',
              payment_method: 'cod',
              payment_status: 'unpaid',
              delivery_address: 'Near Chiro Market',
              customer_phone: '+251911223344',
              customer: { full_name: 'Bontu' },
              kebele: { name: 'Kebele 01' },
            },
          },
        ],
        summary: { totalDeliveries: 2, activeDeliveries: 1, totalEarnings: 65 },
      }),
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <DriverDeliveriesPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('CFD-20261211-8888')).toBeInTheDocument();
    expect(screen.getByText(/65\.00 ETB/i)).toBeInTheDocument();

    const codeInput = screen.getByPlaceholderText(/6-digit code/i);
    await user.type(codeInput, '654321');
    await user.click(screen.getByRole('button', { name: /Verify & complete/i }));

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/driver/deliveries/ord-1/deliver'),
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ delivery_code: '654321' }),
      })
    );
  });
});
