import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import { ProtectedRoute } from '../routes/ProtectedRoute.jsx';
import RegisterPage from './RegisterPage.jsx';

describe('Auth Pages & Route Protection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('RegisterPage renders Customer, Farmer, and Delivery Rider without Admin and toggles farm field', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        kebeles: [{ id: '11111111-1111-4111-8111-111111111101', name: 'Kebele 01' }],
      }),
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <RegisterPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: /Customer/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Farmer/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delivery Rider/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Admin/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Farmer/i }));
    expect(screen.getByLabelText(/Farm name/i)).toBeInTheDocument();
    expect(screen.getByText(/require administrator approval/i)).toBeInTheDocument();
  });

  it('ProtectedRoute redirects unauthenticated users to /login', async () => {
    render(
      <MemoryRouter initialEntries={['/profile']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>Login Target</div>} />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <div>Private Profile</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Login Target')).toBeInTheDocument();
  });
});
