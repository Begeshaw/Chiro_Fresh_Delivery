import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function AdminSettlementsPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();

  const [farmers, setFarmers] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [feedbackList, setFeedbackList] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const [farmerId, setFarmerId] = useState('');
  const [periodStart, setPeriodStart] = useState(today.slice(0, 8) + '01');
  const [periodEnd, setPeriodEnd] = useState(today);
  const [feePercent, setFeePercent] = useState('5');

  const loadAll = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const [usrRes, setRes, fbRes] = await Promise.all([
        apiRequest('/admin/users?role=farmer&approval_status=approved', { token: accessToken }),
        apiRequest('/admin/settlements', { token: accessToken }),
        apiRequest('/admin/feedback', { token: accessToken }),
      ]);
      const farmerList = usrRes.users || [];
      setFarmers(farmerList);
      if (!farmerId && farmerList[0]?.id) {
        setFarmerId(farmerList[0].id);
      }
      setSettlements(setRes.settlements || []);
      setFeedbackList(fbRes.feedback || []);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken, farmerId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateSettlement = async (e) => {
    e.preventDefault();
    setFormError('');
    try {
      await apiRequest('/admin/settlements', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          farmer_id: farmerId,
          period_start: periodStart,
          period_end: periodEnd,
          platform_fee_percent: Number(feePercent),
        }),
      });
      await loadAll();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const handleMarkPaid = async (id) => {
    try {
      await apiRequest(`/admin/settlements/${id}/pay`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ reference_note: 'Settled by Chiro Admin' }),
      });
      await loadAll();
    } catch (err) {
      setFormError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('admin.settlementsTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('admin.settlementsSubtitle')}</p>
      </div>

      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={loadAll} />}

      {status === 'success' && (
        <>
          <section className="rounded-2xl border border-green-100 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">{t('admin.createSettlement')}</h2>
            <form
              onSubmit={handleCreateSettlement}
              className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-5"
            >
              <select
                required
                value={farmerId}
                onChange={(e) => setFarmerId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2"
              >
                {farmers.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.farm_name || f.full_name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                required
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="date"
                required
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="min-h-10 rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800"
              >
                {t('admin.calculateBtn')}
              </button>
              <div className="flex items-center gap-2 text-xs text-slate-600 sm:col-span-5">
                <label htmlFor="fee-pct">{t('admin.platformFeePct')}</label>
                <input
                  id="fee-pct"
                  type="number"
                  min="0"
                  max="50"
                  value={feePercent}
                  onChange={(e) => setFeePercent(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                />
              </div>
            </form>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">{t('admin.settlementsList')}</h2>
            {settlements.length === 0 ? (
              <EmptyState title={t('farmer.noSettlementsTitle')} />
            ) : (
              <div className="space-y-2">
                {settlements.map((s) => (
                  <article
                    key={s.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-green-100 bg-white p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {s.farmer?.farm_name || s.farmer?.full_name} ({s.period_start} → {s.period_end})
                      </p>
                      <p className="text-xs text-slate-600">
                        {t('farmer.grossLabel')}: {Number(s.gross_amount).toFixed(2)} ·{' '}
                        {t('farmer.feeLabel')}: {Number(s.platform_fee).toFixed(2)} · Net:{' '}
                        <strong>
                          {Number(s.net_amount).toFixed(2)} {t('products.currency')}
                        </strong>
                      </p>
                    </div>
                    {s.status === 'pending' ? (
                      <button
                        type="button"
                        onClick={() => handleMarkPaid(s.id)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>{t('admin.markPaidBtn')}</span>
                      </button>
                    ) : (
                      <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">
                        {s.status}
                      </span>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">{t('admin.feedbackTitle')}</h2>
            {feedbackList.length === 0 ? (
              <EmptyState title={t('admin.noFeedback')} />
            ) : (
              <div className="space-y-2">
                {feedbackList.map((fb) => (
                  <article
                    key={fb.id}
                    className="rounded-xl border border-green-100 bg-white p-4 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-slate-900">
                        {fb.order?.order_number} · {fb.farmer?.farm_name || fb.farmer?.full_name}
                      </p>
                      <span className="inline-flex items-center gap-1 font-bold text-orange-600">
                        <Star className="h-4 w-4 fill-orange-500 text-orange-500" />
                        {fb.rating}/5
                      </span>
                    </div>
                    {fb.comment && <p className="mt-1 text-xs text-slate-700">{fb.comment}</p>}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
