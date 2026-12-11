import { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, ShoppingBag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function FarmerSettlementsPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();

  const [summary, setSummary] = useState({
    deliveredOrdersCount: 0,
    totalGrossSales: 0,
    totalSettled: 0,
  });
  const [settlements, setSettlements] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest('/farmer/settlements', { token: accessToken });
      setSummary(res.summary || { deliveredOrdersCount: 0, totalGrossSales: 0, totalSettled: 0 });
      setSettlements(res.settlements || []);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('farmer.settlementsTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('farmer.settlementsSubtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-green-100 bg-green-50/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-green-800">
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>{t('farmer.deliveredOrders')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {summary.deliveredOrdersCount}
          </p>
        </div>

        <div className="rounded-xl border border-green-100 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-green-800">
            <Banknote className="h-4 w-4" aria-hidden="true" />
            <span>{t('farmer.grossSales')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {Number(summary.totalGrossSales).toFixed(2)} {t('products.currency')}
          </p>
        </div>

        <div className="rounded-xl border border-orange-100 bg-orange-50/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-orange-800">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{t('farmer.totalSettled')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {Number(summary.totalSettled).toFixed(2)} {t('products.currency')}
          </p>
        </div>
      </div>

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={loadData} />}
      {status === 'success' && settlements.length === 0 && (
        <EmptyState
          title={t('farmer.noSettlementsTitle')}
          message={t('farmer.noSettlementsMsg')}
        />
      )}

      {status === 'success' && settlements.length > 0 && (
        <div className="space-y-3">
          {settlements.map((s) => (
            <article
              key={s.id}
              className="flex flex-col justify-between gap-2 rounded-xl border border-green-100 bg-white p-4 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {s.period_start} → {s.period_end}
                </p>
                <p className="text-xs text-slate-600">
                  {t('farmer.grossLabel')}: {Number(s.gross_amount).toFixed(2)} ·{' '}
                  {t('farmer.feeLabel')}: {Number(s.platform_fee).toFixed(2)}
                </p>
                {s.reference_note && (
                  <p className="mt-0.5 text-xs text-slate-500">{s.reference_note}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-base font-extrabold text-green-800">
                  {Number(s.net_amount).toFixed(2)} {t('products.currency')}
                </p>
                <span className="inline-block rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                  {s.status}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
