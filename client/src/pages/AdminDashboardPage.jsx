import { useCallback, useEffect, useState } from 'react';
import { BarChart3, ClipboardList, Coins, MapPin, ShieldCheck, Truck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AdminCharts } from '../components/AdminCharts.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function AdminDashboardPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();

  const [reports, setReports] = useState(null);
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const [repRes, ordRes] = await Promise.all([
        apiRequest('/admin/reports', { token: accessToken }),
        apiRequest(`/admin/orders${qs}`, { token: accessToken }),
      ]);
      setReports(repRes);
      setOrders(ordRes.orders || []);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken, statusFilter]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('admin.dashboardTitle')}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('admin.dashboardSubtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/approvals"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-green-700 px-3 py-2 text-xs font-semibold text-green-800 hover:bg-green-50"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>{t('nav.approvals')}</span>
          </Link>
          <Link
            to="/admin/dispatch"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-green-700 px-3 py-2 text-xs font-semibold text-green-800 hover:bg-green-50"
          >
            <Truck className="h-4 w-4" aria-hidden="true" />
            <span>{t('nav.dispatch')}</span>
          </Link>
          <Link
            to="/admin/catalog"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-green-700 px-3 py-2 text-xs font-semibold text-green-800 hover:bg-green-50"
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            <span>{t('admin.catalogLink')}</span>
          </Link>
          <Link
            to="/admin/settlements"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-700"
          >
            <Coins className="h-4 w-4" aria-hidden="true" />
            <span>{t('admin.settlementsLink')}</span>
          </Link>
        </div>
      </div>

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={loadDashboard} />}

      {status === 'success' && reports && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-green-100 bg-green-50/50 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-green-800">
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>{t('admin.totalOrders')}</span>
              </div>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{reports.totalOrders}</p>
            </div>

            <div className="rounded-xl border border-green-100 bg-white p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-green-800">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                <span>{t('admin.deliveredSales')}</span>
              </div>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {Number(reports.totalDeliveredSales).toFixed(2)} {t('products.currency')}
              </p>
            </div>

            <div className="rounded-xl border border-orange-100 bg-orange-50/50 p-4">
              <p className="text-xs font-semibold text-orange-800">{t('admin.topProductLabel')}</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">
                {reports.topProducts?.[0]?.name || '—'}
              </p>
            </div>
          </div>

          <AdminCharts reports={reports} />

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">{t('admin.orderMonitorTitle')}</h2>
              <select
                aria-label={t('admin.filterStatus')}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
              >
                <option value="">{t('admin.filterAll')}</option>
                {['pending', 'confirmed', 'assigned', 'picked_up', 'delivered', 'cancelled', 'rejected', 'failed'].map(
                  (s) => (
                    <option key={s} value={s}>
                      {t(`orders.statuses.${s}`)}
                    </option>
                  )
                )}
              </select>
            </div>

            {orders.length === 0 ? (
              <EmptyState title={t('orders.emptyTitle')} message={t('admin.noOrdersFilter')} />
            ) : (
              <div className="space-y-2">
                {orders.map((ord) => (
                  <Link
                    key={ord.id}
                    to={`/orders/${ord.id}`}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-green-100 bg-white p-4 transition hover:border-green-300 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">{ord.order_number}</p>
                      <p className="text-xs text-slate-600">
                        {ord.customer?.full_name} → {ord.farmer?.farm_name || ord.farmer?.full_name} ·{' '}
                        {ord.kebele?.name}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-green-800">
                        {Number(ord.total_amount).toFixed(2)} {t('products.currency')}
                      </span>
                      <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                        {t(`orders.statuses.${ord.status}`)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
