import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Sparkles, Truck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function AdminDispatchPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();

  const [orders, setOrders] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [selectedDriverByOrder, setSelectedDriverByOrder] = useState({});
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [assignError, setAssignError] = useState('');
  const [busyOrderId, setBusyOrderId] = useState(null);

  const loadDispatchData = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const [ordRes, drvRes] = await Promise.all([
        apiRequest('/admin/deliveries/ready-orders', { token: accessToken }),
        apiRequest('/admin/deliveries/suggested-drivers', { token: accessToken }),
      ]);
      const drvList = drvRes.drivers || [];
      setOrders(ordRes.orders || []);
      setDrivers(drvList);

      // Pre-select suggested driver (fewest active deliveries)
      const suggestedId = drvList[0]?.id || '';
      const defaults = {};
      for (const o of ordRes.orders || []) {
        defaults[o.id] = suggestedId;
      }
      setSelectedDriverByOrder(defaults);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken]);

  useEffect(() => {
    loadDispatchData();
  }, [loadDispatchData]);

  const handleAssign = async (orderId) => {
    const driverId = selectedDriverByOrder[orderId];
    if (!driverId) return;
    setBusyOrderId(orderId);
    setAssignError('');
    try {
      await apiRequest('/admin/deliveries/assign', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ order_id: orderId, driver_id: driverId }),
      });
      await loadDispatchData();
    } catch (err) {
      setAssignError(err.message);
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('admin.dispatchTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('admin.dispatchSubtitle')}</p>
      </div>

      {assignError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
          <span>{assignError}</span>
        </div>
      )}

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={loadDispatchData} />}
      {status === 'success' && orders.length === 0 && (
        <EmptyState title={t('admin.dispatchEmptyTitle')} message={t('admin.dispatchEmptyMsg')} />
      )}

      {status === 'success' && orders.length > 0 && (
        <div className="space-y-4">
          {orders.map((order) => (
            <article
              key={order.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-green-100 bg-white p-4 shadow-xs sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900">{order.order_number}</h2>
                  <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                    {order.payment_method.toUpperCase()} · {order.payment_status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {order.farmer?.farm_name || order.farmer?.full_name} →{' '}
                  {order.kebele?.name || ''} ({order.delivery_address})
                </p>
              </div>

              {drivers.length === 0 ? (
                <span className="text-xs font-semibold text-orange-700">
                  {t('admin.noAvailableDrivers')}
                </span>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <select
                    aria-label={t('admin.selectDriver')}
                    value={selectedDriverByOrder[order.id] || ''}
                    onChange={(e) =>
                      setSelectedDriverByOrder((prev) => ({ ...prev, [order.id]: e.target.value }))
                    }
                    className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                  >
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name} ({d.active_deliveries} {t('admin.activeSuffix')})
                        {d.suggested ? ` ★ ${t('admin.suggestedTag')}` : ''}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={busyOrderId === order.id}
                    onClick={() => handleAssign(order.id)}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-green-700 px-4 py-2 text-xs font-semibold text-white hover:bg-green-800 disabled:opacity-60"
                  >
                    {drivers[0]?.id === selectedDriverByOrder[order.id] ? (
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Truck className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{t('admin.assignBtn')}</span>
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
