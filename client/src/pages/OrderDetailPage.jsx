import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CreditCard,
  KeyRound,
  Printer,
  RefreshCw,
  RotateCcw,
  Star,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { OrderTimeline } from '../components/OrderTimeline.jsx';
import { ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { apiRequest } from '../services/apiClient.js';
import { supabase } from '../services/supabaseClient.js';

export default function OrderDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const { accessToken, user } = useAuth();
  const { loadOrderIntoCart } = useCart();
  const navigate = useNavigate();

  const [order, setOrder] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [existingFeedback, setExistingFeedback] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const returnedTxRef = searchParams.get('tx_ref');

  const loadOrder = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest(`/orders/${id}`, { token: accessToken });
      setOrder(res.order);
      if (res.order?.status === 'delivered') {
        const fbRes = await apiRequest(`/feedback/order/${id}`, { token: accessToken }).catch(
          () => ({ feedback: null })
        );
        setExistingFeedback(fbRes.feedback || null);
      }
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken, id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  useEffect(() => {
    if (!supabase || !id) return undefined;
    const channel = supabase
      .channel(`order:${id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
        () => loadOrder()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, loadOrder]);

  // If returning from Chapa checkout, verify server-to-server (never trust return_url alone)
  const handleVerifyChapa = useCallback(
    async (txRefToCheck) => {
      if (!txRefToCheck || !accessToken) return;
      setActionBusy(true);
      setActionError('');
      try {
        await apiRequest(`/payments/chapa/verify/${encodeURIComponent(txRefToCheck)}`, {
          method: 'POST',
          token: accessToken,
        });
        setActionSuccess(t('payments.verifiedSuccess'));
        await loadOrder();
      } catch (err) {
        setActionError(err.message);
      } finally {
        setActionBusy(false);
      }
    },
    [accessToken, loadOrder, t]
  );

  useEffect(() => {
    if (returnedTxRef && order && order.payment_status !== 'paid') {
      handleVerifyChapa(returnedTxRef);
    }
  }, [returnedTxRef, order, handleVerifyChapa]);

  const handlePayChapa = async () => {
    setActionBusy(true);
    setActionError('');
    try {
      const res = await apiRequest('/payments/chapa/initialize', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ order_id: id }),
      });
      if (res.checkout_url) {
        window.location.assign(res.checkout_url);
      }
    } catch (err) {
      setActionError(err.message);
      setActionBusy(false);
    }
  };

  const handlePayWallet = async () => {
    setActionBusy(true);
    setActionError('');
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `wal-${id}-${Date.now()}`;
      await apiRequest('/payments/wallet', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ order_id: id, idempotency_key: idempotencyKey }),
      });
      setActionSuccess(t('payments.walletSuccess'));
      await loadOrder();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancel = async () => {
    setActionBusy(true);
    setActionError('');
    try {
      await apiRequest(`/orders/${id}/cancel`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ reason: 'Cancelled by customer before pickup' }),
      });
      await loadOrder();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    setActionBusy(true);
    setActionError('');
    try {
      const res = await apiRequest('/feedback', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          order_id: id,
          rating,
          comment: comment.trim() || null,
        }),
      });
      setExistingFeedback(res.feedback);
      setActionSuccess(t('feedback.submittedSuccess'));
    } catch (err) {
      setActionError(err.message);
    } finally {
      setActionBusy(false);
    }
  };

  if (status === 'loading') return <LoadingState />;
  if (status === 'error') return <ErrorState message={error} onRetry={loadOrder} />;
  if (!order) return null;

  const isCustomerOwner = user?.id === order.customer_id;
  const canPay =
    isCustomerOwner &&
    order.payment_status === 'unpaid' &&
    ['pending', 'confirmed'].includes(order.status);
  const canCancel =
    isCustomerOwner &&
    ['pending', 'confirmed', 'assigned'].includes(order.status);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          to="/orders"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-green-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t('orders.backToOrders')}</span>
        </Link>

        <div className="flex flex-wrap gap-2">
          {isCustomerOwner && order.items?.length > 0 && (
            <button
              type="button"
              onClick={() => {
                loadOrderIntoCart(order);
                navigate('/cart');
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-green-700 px-3 py-2 text-xs font-semibold text-green-800 hover:bg-green-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{t('orders.orderAgainBtn')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>{t('orders.printReceiptBtn')}</span>
          </button>
        </div>
      </div>

      <div className="space-y-5 rounded-2xl border border-green-100 bg-white p-5 shadow-xs print:border-0 print:shadow-none">
        <div className="hidden border-b border-slate-200 pb-3 print:block">
          <p className="text-lg font-extrabold text-green-800">{t('app.name')}</p>
          <p className="text-xs text-slate-600">{t('orders.receiptHeader')}</p>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">{order.order_number}</h1>
            <p className="mt-1 text-xs text-slate-600">
              {order.farmer?.farm_name || order.farmer?.full_name} · {order.delivery_address}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">
              {t(`orders.statuses.${order.status}`)}
            </span>
            <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-900">
              {order.payment_method.toUpperCase()} · {order.payment_status}
            </span>
          </div>
        </div>

        <OrderTimeline status={order.status} />

        {order.delivery_code && isCustomerOwner && (
          <div className="flex items-center justify-between rounded-xl border border-green-200 bg-green-50 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-green-900">
              <KeyRound className="h-5 w-5 text-green-700" aria-hidden="true" />
              <span>{t('orders.deliveryCodeLabel')}</span>
            </div>
            <span className="font-mono text-2xl font-extrabold tracking-widest text-green-900">
              {order.delivery_code}
            </span>
          </div>
        )}

        <div className="space-y-2 border-t border-green-100 pt-4">
          {(order.items || []).map((item) => (
            <div key={item.id} className="flex justify-between text-sm">
              <span className="text-slate-700">
                {item.product_name} × {item.quantity} ({item.unit})
              </span>
              <span className="font-semibold text-slate-900">
                {Number(item.line_total).toFixed(2)} {t('products.currency')}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-1 border-t border-green-100 pt-3 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>{t('cart.subtotal')}</span>
            <span>
              {Number(order.subtotal).toFixed(2)} {t('products.currency')}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>{t('cart.deliveryFee')}</span>
            <span>
              {Number(order.delivery_fee).toFixed(2)} {t('products.currency')}
            </span>
          </div>
          <div className="flex justify-between text-base font-extrabold text-slate-900">
            <span>{t('cart.total')}</span>
            <span>
              {Number(order.total_amount).toFixed(2)} {t('products.currency')}
            </span>
          </div>
        </div>

        {order.rejection_reason && (
          <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs text-orange-900">
            <strong>{t('orders.rejectionReason')}:</strong> {order.rejection_reason}
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        {actionSuccess && (
          <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-900">
            {actionSuccess}
          </div>
        )}

        {canPay && order.payment_method === 'chapa' && (
          <div className="space-y-3 rounded-xl border border-green-200 bg-green-50/50 p-4">
            <p className="text-xs text-slate-700">{t('payments.chapaTestNumbersHint')}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={actionBusy}
                onClick={handlePayChapa}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
              >
                <CreditCard className="h-4 w-4" aria-hidden="true" />
                <span>{t('payments.payWithChapa')}</span>
              </button>
              {returnedTxRef && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleVerifyChapa(returnedTxRef)}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-green-700 bg-white px-4 py-2.5 text-sm font-semibold text-green-800 hover:bg-green-50"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>{t('payments.verifyStatusBtn')}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {canPay && order.payment_method === 'wallet' && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={actionBusy}
              onClick={handlePayWallet}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
            >
              <Wallet className="h-4 w-4" aria-hidden="true" />
              <span>{t('payments.payWithWallet')}</span>
            </button>
            <Link
              to="/wallet"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-green-700 px-4 py-2.5 text-sm font-semibold text-green-800 hover:bg-green-50"
            >
              {t('wallet.openWallet')}
            </Link>
          </div>
        )}

        {canCancel && (
          <button
            type="button"
            disabled={actionBusy}
            onClick={handleCancel}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2.5 text-sm font-semibold text-orange-900 hover:bg-orange-100 disabled:opacity-60 print:hidden"
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
            <span>{actionBusy ? t('auth.submitting') : t('orders.cancelOrderBtn')}</span>
          </button>
        )}

        {isCustomerOwner && order.status === 'delivered' && (
          <div className="space-y-3 rounded-xl border border-green-200 bg-green-50/40 p-4 print:hidden">
            <h2 className="text-sm font-bold text-slate-900">{t('feedback.title')}</h2>
            {existingFeedback ? (
              <div className="space-y-1 text-sm text-slate-800">
                <p className="flex items-center gap-1 font-bold text-orange-600">
                  {Array.from({ length: existingFeedback.rating }).map((_, idx) => (
                    <Star key={idx} className="h-4 w-4 fill-orange-500 text-orange-500" />
                  ))}
                  <span className="ml-1 text-slate-800">{existingFeedback.rating}/5</span>
                </p>
                {existingFeedback.comment && <p className="text-xs">{existingFeedback.comment}</p>}
              </div>
            ) : (
              <form onSubmit={handleFeedbackSubmit} className="space-y-3">
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      aria-label={t('feedback.starLabel', { count: num })}
                      onClick={() => setRating(num)}
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                        rating >= num
                          ? 'border-orange-300 bg-orange-100 text-orange-600'
                          : 'border-slate-200 bg-white text-slate-400'
                      }`}
                    >
                      <Star className={`h-5 w-5 ${rating >= num ? 'fill-orange-500' : ''}`} />
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t('feedback.commentPlaceholder')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
                >
                  {t('feedback.submitBtn')}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
