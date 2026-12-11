import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowDownLeft, ArrowUpRight, PlusCircle, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function WalletPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();

  const [balance, setBalance] = useState(0);
  const [entries, setEntries] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const [topupAmount, setTopupAmount] = useState('250');
  const [toppingUp, setToppingUp] = useState(false);
  const [topupError, setTopupError] = useState('');

  const loadWallet = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest('/wallet', { token: accessToken });
      setBalance(Number(res.balance || 0));
      setEntries(res.entries || []);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken]);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  const handleTopup = async (e) => {
    e.preventDefault();
    setTopupError('');
    setToppingUp(true);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `topup-${Date.now()}`;

      await apiRequest('/wallet/topup', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          amount: Number(topupAmount),
          idempotency_key: idempotencyKey,
        }),
      });
      await loadWallet();
    } catch (err) {
      setTopupError(err.message);
    } finally {
      setToppingUp(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('wallet.title')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('wallet.subtitle')}</p>
      </div>

      <section className="rounded-2xl border border-green-200 bg-gradient-to-br from-green-700 to-green-800 p-6 text-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-green-100">
            <Wallet className="h-5 w-5" aria-hidden="true" />
            <span>{t('wallet.balanceLabel')}</span>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            {t('wallet.testModeBadge')}
          </span>
        </div>
        <p className="mt-3 text-3xl font-extrabold">
          {balance.toFixed(2)} {t('products.currency')}
        </p>
      </section>

      <section className="rounded-2xl border border-green-100 bg-white p-5 shadow-xs">
        <h2 className="text-base font-bold text-slate-900">{t('wallet.addFundsTitle')}</h2>

        {topupError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
            <span>{topupError}</span>
          </div>
        )}

        <form onSubmit={handleTopup} className="mt-3 flex flex-col gap-3 sm:flex-row">
          <label htmlFor="wallet-topup" className="sr-only">
            {t('wallet.amountLabel')}
          </label>
          <input
            id="wallet-topup"
            type="number"
            min="1"
            max="10000"
            step="1"
            required
            value={topupAmount}
            onChange={(e) => setTopupAmount(e.target.value)}
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-base"
          />
          <button
            type="submit"
            disabled={toppingUp}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            <span>{toppingUp ? t('auth.submitting') : t('wallet.topupBtn')}</span>
          </button>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">{t('wallet.historyTitle')}</h2>

        {status === 'loading' && <LoadingState />}
        {status === 'error' && <ErrorState message={error} onRetry={loadWallet} />}
        {status === 'success' && entries.length === 0 && (
          <EmptyState title={t('wallet.emptyTitle')} message={t('wallet.emptyMessage')} />
        )}

        {status === 'success' && entries.length > 0 && (
          <div className="space-y-2">
            {entries.map((entry) => {
              const isCredit = Number(entry.signed_amount) >= 0;
              return (
                <article
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-green-100 bg-white p-4"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                        isCredit ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{entry.description}</p>
                      <p className="text-xs text-slate-500">
                        {entry.entry_type} · {entry.tx_ref}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p
                      className={`text-sm font-extrabold ${
                        isCredit ? 'text-green-700' : 'text-orange-700'
                      }`}
                    >
                      {isCredit ? '+' : ''}
                      {Number(entry.signed_amount).toFixed(2)} {t('products.currency')}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t('wallet.balanceAfter')}: {Number(entry.balance_after).toFixed(2)}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
