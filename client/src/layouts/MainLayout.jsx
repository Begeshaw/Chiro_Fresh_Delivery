import {
  BarChart3,
  ClipboardList,
  Coins,
  Heart,
  LogIn,
  LogOut,
  ShieldCheck,
  ShoppingBasket,
  ShoppingCart,
  Sprout,
  TrendingUp,
  Truck,
  User,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '../components/LanguageSwitcher.jsx';
import { NotificationBell } from '../components/NotificationBell.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';

/**
 * Mobile-first application shell with fresh green, white, and orange theme.
 */
export function MainLayout() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const { itemCount } = useCart();

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <header className="sticky top-0 z-20 border-b border-green-100 bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-green-800">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-700 text-white">
              <Sprout className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-base font-bold leading-tight">{t('app.name')}</span>
              <span className="block text-xs text-slate-600">{t('app.city')}</span>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-2">
            <LanguageSwitcher />
            <Link
              to="/browse"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-50"
            >
              <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('nav.browse')}</span>
            </Link>

            <Link
              to="/market-board"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-50"
            >
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
              <span className="hidden md:inline">{t('nav.marketBoard')}</span>
            </Link>

            <Link
              to="/cart"
              className="relative inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-50"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('nav.cart')}</span>
              {itemCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-600 px-1.5 text-xs font-bold text-white">
                  {itemCount}
                </span>
              )}
            </Link>

            {!user ? (
              <>
                <Link
                  to="/login"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-green-700 px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-50"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>{t('nav.login')}</span>
                </Link>
                <Link
                  to="/register"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-orange-700"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>{t('nav.register')}</span>
                </Link>
              </>
            ) : (
              <>
                {user.role === 'customer' && (
                  <>
                    <Link
                      to="/orders"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                    >
                      <ClipboardList className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">{t('nav.myOrders')}</span>
                    </Link>
                    <Link
                      to="/favorites"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                    >
                      <Heart className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden md:inline">{t('nav.favorites')}</span>
                    </Link>
                    <Link
                      to="/wallet"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                    >
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">{t('nav.wallet')}</span>
                    </Link>
                  </>
                )}
                {user.role === 'farmer' && user.approval_status === 'approved' && (
                  <>
                    <Link
                      to="/farmer/products"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                    >
                      <Sprout className="h-4 w-4" aria-hidden="true" />
                      <span>{t('nav.farmerProducts')}</span>
                    </Link>
                    <Link
                      to="/farmer/orders"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                    >
                      <ClipboardList className="h-4 w-4" aria-hidden="true" />
                      <span>{t('nav.farmerOrders')}</span>
                    </Link>
                    <Link
                      to="/farmer/settlements"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                    >
                      <Coins className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">{t('nav.farmerSettlements')}</span>
                    </Link>
                  </>
                )}
                {user.role === 'delivery' && user.approval_status === 'approved' && (
                  <Link
                    to="/driver/deliveries"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                  >
                    <Truck className="h-4 w-4" aria-hidden="true" />
                    <span>{t('nav.deliveries')}</span>
                  </Link>
                )}
                {user.role === 'admin' && (
                  <>
                    <Link
                      to="/admin"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                    >
                      <BarChart3 className="h-4 w-4" aria-hidden="true" />
                      <span>{t('nav.adminDashboard')}</span>
                    </Link>
                    <Link
                      to="/admin/approvals"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">{t('nav.approvals')}</span>
                    </Link>
                    <Link
                      to="/admin/dispatch"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-100"
                    >
                      <Truck className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">{t('nav.dispatch')}</span>
                    </Link>
                  </>
                )}
                <NotificationBell />
                <Link
                  to="/profile"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-green-700 px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-50"
                >
                  <User className="h-4 w-4" aria-hidden="true" />
                  <span>{t('nav.profile')}</span>
                </Link>
                <button
                  type="button"
                  onClick={signOut}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-sm font-semibold text-white hover:bg-orange-700"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('nav.logout')}</span>
                </button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10">
        <Outlet />
      </main>

      <footer className="border-t border-green-100 bg-green-50/40 py-5 text-center text-xs text-slate-600 print:hidden">
        <div className="mx-auto max-w-6xl px-4">
          <p className="font-medium text-green-800">{t('app.name')}</p>
          <p className="mt-1">{t('footer.credit')}</p>
        </div>
      </footer>
    </div>
  );
}
