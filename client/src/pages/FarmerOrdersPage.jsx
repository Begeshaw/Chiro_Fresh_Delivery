import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function FarmerOrdersPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();

  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [rejectReasons, setRejectReasons] = useState({});

  const loadOrders = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest('/farmer/orders', { token: accessToken });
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

  const handleConfirm = async (orderId) => {
    setBusyId(orderId);
    setActionError('');
    try {
      await apiRequest(`/farmer/orders/${orderId}/confirm`, {
        method: 'PATCH',
        token: accessToken,
      });
      await loadOrders();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (orderId) => {
    const reason = (rejectReasons[orderId] || '').trim();
    if (reason.length < 3) {
      setActionError(t('orders.rejectReasonRequired'));
      return;
    }
    setBusyId(orderId);
    setActionError('');
    try {
      await apiRequest(`/farmer/orders/${orderId}/reject`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ rejection_reason: reason }),
      });
      await loadOrders();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('orders.farmerOrdersTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('orders.farmerOrdersSubtitle')}</p>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={loadOrders} />}
      {status === 'success' && orders.length === 0 && (
        <EmptyState title={t('orders.emptyTitle')} message={t('orders.farmerEmptyMessage')} />
      )}

      {status === 'success' && orders.length > 0 && (
        <div className="space-y-4">
          {orders.map((order) => (
            <article
              key={order.id}
              className="space-y-3 rounded-2xl border border-green-100 bg-white p-4 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{order.order_number}</h2>
                  <p className="text-xs text-slate-600">
                    {order.customer?.full_name} · {order.customer_phone} · {order.delivery_address}
                  </p>
                </div>
                <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">
                  {t(`orders.statuses.${order.status}`)}
                </span>
              </div>

              <ul className="space-y-1 border-t border-green-50 pt-2 text-sm text-slate-700">
                {(order.items || []).map((item) => (
                  <li key={item.id} className="flex justify-between">
                    <span>
                      {item.product_name} × {item.quantity} {item.unit}
                    </span>
                    <span className="font-semibold">
                      {Number(item.line_total).toFixed(2)} {t('products.currency')}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="flex justify-between border-t border-green-50 pt-2 text-sm font-bold text-slate-900">
                <span>{t('cart.total')}</span>
                <span>
                  {Number(order.total_amount).toFixed(2)} {t('products.currency')}
                </span>
              </div>

              {order.status === 'pending' && (
                <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() => handleConfirm(order.id)}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
                  >
                    <CheckCircle className="h-4 w-4" aria-hidden="true" />
                    <span>{t('orders.confirmBtn')}</span>
                  </button>

                  <div className="flex flex-1 gap-2">
                    <input
                      type="text"
                      placeholder={t('orders.rejectPlaceholder')}
                      value={rejectReasons[order.id] || ''}
                      onChange={(e) =>
                        setRejectReasons((prev) => ({ ...prev, [order.id]: e.target.value }))
                      }
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => handleReject(order.id)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-900 hover:bg-orange-100 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      <span>{t('orders.rejectBtn')}</span>
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
