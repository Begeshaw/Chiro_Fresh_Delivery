import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Coins, MapPin, PackageCheck, Phone, Truck, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function DriverDeliveriesPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();

  const [deliveries, setDeliveries] = useState([]);
  const [summary, setSummary] = useState({ totalDeliveries: 0, activeDeliveries: 0, totalEarnings: 0 });
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [codes, setCodes] = useState({});
  const [failReasons, setFailReasons] = useState({});

  const loadDeliveries = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest('/driver/deliveries', { token: accessToken });
      setDeliveries(res.deliveries || []);
      setSummary(res.summary || { totalDeliveries: 0, activeDeliveries: 0, totalEarnings: 0 });
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken]);

  useEffect(() => {
    loadDeliveries();
  }, [loadDeliveries]);

  const handlePickup = async (orderId) => {
    setBusyOrderId(orderId);
    setActionError('');
    try {
      await apiRequest(`/driver/deliveries/${orderId}/pickup`, {
        method: 'PATCH',
        token: accessToken,
      });
      await loadDeliveries();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleDeliver = async (orderId) => {
    const code = (codes[orderId] || '').trim();
    if (!/^\d{6}$/.test(code)) {
      setActionError(t('driver.codeFormatError'));
      return;
    }
    setBusyOrderId(orderId);
    setActionError('');
    try {
      await apiRequest(`/driver/deliveries/${orderId}/deliver`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ delivery_code: code }),
      });
      await loadDeliveries();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleFail = async (orderId) => {
    const reason = (failReasons[orderId] || '').trim();
    if (reason.length < 3) {
      setActionError(t('driver.failReasonRequired'));
      return;
    }
    setBusyOrderId(orderId);
    setActionError('');
    try {
      await apiRequest(`/driver/deliveries/${orderId}/fail`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ failure_reason: reason }),
      });
      await loadDeliveries();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('driver.title')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('driver.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-green-100 bg-green-50/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-green-800">
            <Truck className="h-4 w-4" aria-hidden="true" />
            <span>{t('driver.activeCount')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{summary.activeDeliveries}</p>
        </div>

        <div className="rounded-xl border border-green-100 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-green-800">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{t('driver.completedCount')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{summary.totalDeliveries}</p>
        </div>

        <div className="rounded-xl border border-orange-100 bg-orange-50/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-orange-800">
            <Coins className="h-4 w-4" aria-hidden="true" />
            <span>{t('driver.earningsLabel')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {Number(summary.totalEarnings).toFixed(2)} {t('products.currency')}
          </p>
        </div>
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
      {status === 'error' && <ErrorState message={error} onRetry={loadDeliveries} />}
      {status === 'success' && deliveries.length === 0 && (
        <EmptyState title={t('driver.emptyTitle')} message={t('driver.emptyMessage')} />
      )}

      {status === 'success' && deliveries.length > 0 && (
        <div className="space-y-4">
          {deliveries.map((del) => {
            const ord = del.order || {};
            const isBusy = busyOrderId === del.order_id;
            return (
              <article
                key={del.id}
                className="space-y-3 rounded-2xl border border-green-100 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{ord.order_number}</h2>
                    <p className="text-xs text-slate-600">
                      {t('driver.feeEarned')}: {Number(del.driver_earning).toFixed(2)}{' '}
                      {t('products.currency')} · {ord.payment_method?.toUpperCase()} (
                      {ord.payment_status})
                    </p>
                  </div>
                  <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">
                    {t(`orders.statuses.${del.status}`)}
                  </span>
                </div>

                <div className="space-y-1 text-xs text-slate-700">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-green-700" aria-hidden="true" />
                    <span>
                      {ord.kebele?.name ? `${ord.kebele.name} — ` : ''}
                      {ord.delivery_address}
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-green-700" aria-hidden="true" />
                    <span>
                      {ord.customer?.full_name}: {ord.customer_phone}
                    </span>
                  </p>
                </div>

                {del.status === 'assigned' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handlePickup(del.order_id)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
                  >
                    <PackageCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{t('driver.confirmPickupBtn')}</span>
                  </button>
                )}

                {del.status === 'picked_up' && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder={t('driver.enterCodePlaceholder')}
                      value={codes[del.order_id] || ''}
                      onChange={(e) =>
                        setCodes((prev) => ({ ...prev, [del.order_id]: e.target.value }))
                      }
                      className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono tracking-widest sm:w-44"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeliver(del.order_id)}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>{t('driver.completeDeliveryBtn')}</span>
                    </button>
                  </div>
                )}

                {['assigned', 'picked_up'].includes(del.status) && (
                  <div className="flex flex-col gap-2 border-t border-green-50 pt-3 sm:flex-row">
                    <input
                      type="text"
                      placeholder={t('driver.failPlaceholder')}
                      value={failReasons[del.order_id] || ''}
                      onChange={(e) =>
                        setFailReasons((prev) => ({ ...prev, [del.order_id]: e.target.value }))
                      }
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleFail(del.order_id)}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-900 hover:bg-orange-100 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      <span>{t('driver.markFailedBtn')}</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
