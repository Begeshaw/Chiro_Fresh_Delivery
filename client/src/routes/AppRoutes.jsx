import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { MainLayout } from '../layouts/MainLayout.jsx';
import { EmptyState, LoadingState } from '../components/StatusStates.jsx';
import { ProtectedRoute } from './ProtectedRoute.jsx';

const HomePage = lazy(() => import('../pages/HomePage.jsx'));
const BrowsePage = lazy(() => import('../pages/BrowsePage.jsx'));
const MarketBoardPage = lazy(() => import('../pages/MarketBoardPage.jsx'));
const FavoritesPage = lazy(() => import('../pages/FavoritesPage.jsx'));
const ProductDetailPage = lazy(() => import('../pages/ProductDetailPage.jsx'));
const CartPage = lazy(() => import('../pages/CartPage.jsx'));
const CustomerOrdersPage = lazy(() => import('../pages/CustomerOrdersPage.jsx'));
const OrderDetailPage = lazy(() => import('../pages/OrderDetailPage.jsx'));
const WalletPage = lazy(() => import('../pages/WalletPage.jsx'));
const FarmerProductsPage = lazy(() => import('../pages/FarmerProductsPage.jsx'));
const FarmerOrdersPage = lazy(() => import('../pages/FarmerOrdersPage.jsx'));
const FarmerSettlementsPage = lazy(() => import('../pages/FarmerSettlementsPage.jsx'));
const DriverDeliveriesPage = lazy(() => import('../pages/DriverDeliveriesPage.jsx'));
const AdminDashboardPage = lazy(() => import('../pages/AdminDashboardPage.jsx'));
const AdminApprovalsPage = lazy(() => import('../pages/AdminApprovalsPage.jsx'));
const AdminDispatchPage = lazy(() => import('../pages/AdminDispatchPage.jsx'));
const AdminCatalogPage = lazy(() => import('../pages/AdminCatalogPage.jsx'));
const AdminSettlementsPage = lazy(() => import('../pages/AdminSettlementsPage.jsx'));
const LoginPage = lazy(() => import('../pages/LoginPage.jsx'));
const RegisterPage = lazy(() => import('../pages/RegisterPage.jsx'));
const ResetPasswordPage = lazy(() => import('../pages/ResetPasswordPage.jsx'));
const PendingApprovalPage = lazy(() => import('../pages/PendingApprovalPage.jsx'));
const ProfilePage = lazy(() => import('../pages/ProfilePage.jsx'));

/**
 * Central application routes with lazy-loaded pages and role protection.
 */
export function AppRoutes() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md p-8">
          <LoadingState />
        </div>
      }
    >
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/browse" element={<BrowsePage />} />
          <Route path="/market-board" element={<MarketBoardPage />} />
          <Route
            path="/favorites"
            element={
              <ProtectedRoute allowedRoles={['customer']}>
                <FavoritesPage />
              </ProtectedRoute>
            }
          />
          <Route path="/products/:id" element={<ProductDetailPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route
            path="/orders"
            element={
              <ProtectedRoute allowedRoles={['customer']}>
                <CustomerOrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/orders/:id"
            element={
              <ProtectedRoute requireApproved={false}>
                <OrderDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/wallet"
            element={
              <ProtectedRoute requireApproved={false}>
                <WalletPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/farmer/products"
            element={
              <ProtectedRoute allowedRoles={['farmer']}>
                <FarmerProductsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/farmer/orders"
            element={
              <ProtectedRoute allowedRoles={['farmer']}>
                <FarmerOrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/farmer/settlements"
            element={
              <ProtectedRoute allowedRoles={['farmer']}>
                <FarmerSettlementsPage />
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/pending-approval" element={<PendingApprovalPage />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute requireApproved={false}>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/approvals"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminApprovalsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/dispatch"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDispatchPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/catalog"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminCatalogPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/settlements"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminSettlementsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/driver/deliveries"
            element={
              <ProtectedRoute allowedRoles={['delivery']}>
                <DriverDeliveriesPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<EmptyState />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
