import { useCallback, useEffect, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function MarketBoardPage() {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState([]);
  const [boardDate, setBoardDate] = useState('');
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const loadBoard = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest('/products/market-prices');
      setItems(res.items || []);
      setBoardDate(res.date || '');
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  const getCategoryLabel = (cat) => {
    if (!cat) return '—';
    if (i18n.language === 'om' && cat.name_om) return cat.name_om;
    if (i18n.language === 'am' && cat.name_am) return cat.name_am;
    return cat.name;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <TrendingUp className="h-6 w-6 text-green-700" aria-hidden="true" />
            <span>{t('market.title')}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t('market.subtitle')}</p>
        </div>
        {boardDate && (
          <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800">
            {boardDate}
          </span>
        )}
      </div>

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={loadBoard} />}
      {status === 'success' && items.length === 0 && (
        <EmptyState title={t('market.emptyTitle')} message={t('market.emptyMessage')} />
      )}

      {status === 'success' && items.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-green-100 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-green-100 text-left text-sm">
            <thead className="bg-green-50/70 text-xs font-bold uppercase text-green-900">
              <tr>
                <th className="px-4 py-3">{t('market.colProduct')}</th>
                <th className="px-4 py-3">{t('market.colCategory')}</th>
                <th className="px-4 py-3">{t('market.colLowest')}</th>
                <th className="px-4 py-3">{t('market.colAverage')}</th>
                <th className="px-4 py-3">{t('market.colHighest')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-green-50">
              {items.map((row) => (
                <tr key={`${row.product_name}-${row.unit}`} className="hover:bg-green-50/30">
                  <td className="px-4 py-3 font-bold text-slate-900">
                    {row.product_name}{' '}
                    <span className="text-xs font-normal text-slate-500">/ {row.unit}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {getCategoryLabel(row.category)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-green-700">
                    {Number(row.min_price).toFixed(2)} {t('products.currency')}
                  </td>
                  <td className="px-4 py-3 font-bold text-slate-900">
                    {Number(row.avg_price).toFixed(2)} {t('products.currency')}
                  </td>
                  <td className="px-4 py-3 font-semibold text-orange-700">
                    {Number(row.max_price).toFixed(2)} {t('products.currency')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
