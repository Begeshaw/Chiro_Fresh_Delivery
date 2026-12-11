import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, Package, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function CustomerOrdersPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();
  const { loadOrderIntoCart } = useCart();
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const loadOrders = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest('/orders', { token: accessToken });
      setOrders(res.orders || []);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('orders.myOrdersTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('orders.myOrdersSubtitle')}</p>
      </div>

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={loadOrders} />}
      {status === 'success' && orders.length === 0 && (
        <EmptyState title={t('orders.emptyTitle')} message={t('orders.emptyMessage')} />
      )}

      {status === 'success' && orders.length > 0 && (
        <div className="space-y-3">
          {orders.map((order) => (
            <article
              key={order.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-green-100 bg-white p-4 transition hover:border-green-300 sm:flex-row sm:items-center"
            >
              <Link to={`/orders/${order.id}`} className="flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Package className="h-4 w-4 text-green-700" aria-hidden="true" />
                  <span className="font-bold text-slate-900">{order.order_number}</span>
                  <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                    {t(`orders.statuses.${order.status}`)}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {order.farmer?.farm_name || order.farmer?.full_name} ·{' '}
                  {Number(order.total_amount).toFixed(2)} {t('products.currency')} ·{' '}
                  {order.payment_method.toUpperCase()} ({order.payment_status})
                </p>
              </Link>

              <div className="flex items-center gap-2">
                {order.items?.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      loadOrderIntoCart(order);
                      navigate('/cart');
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-green-700 px-3 py-1.5 text-xs font-semibold text-green-800 hover:bg-green-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('orders.orderAgainBtn')}</span>
                  </button>
                )}
                <Link
                  to={`/orders/${order.id}`}
                  aria-label={order.order_number}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-50"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
