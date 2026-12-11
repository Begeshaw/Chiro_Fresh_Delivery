import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import WalletPage from './WalletPage.jsx';

describe('WalletPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders wallet balance and ledger history and allows test top-up', async () => {
    const user = userEvent.setup();
    let balance = 100;
    const entries = [
      {
        id: 'w-1',
        entry_type: 'topup',
        signed_amount: 100,
        balance_after: 100,
        tx_ref: 'TOPUP-1',
        description: 'Test-mode wallet top-up',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      if (String(url).includes('/wallet/topup') && opts?.method === 'POST') {
        balance += 250;
        entries.unshift({
          id: 'w-2',
          entry_type: 'topup',
          signed_amount: 250,
          balance_after: balance,
          tx_ref: 'TOPUP-2',
          description: 'Test-mode wallet top-up',
        });
        return { ok: true, json: async () => ({ balance }) };
      }
      return { ok: true, json: async () => ({ balance, entries }) };
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <WalletPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/^100\.00 ETB$/i)).toBeInTheDocument();
    expect(screen.getByText(/TOPUP-1/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Top up test wallet/i }));
    expect(await screen.findByText(/^350\.00 ETB$/i)).toBeInTheDocument();
  });
});
