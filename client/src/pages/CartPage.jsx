import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function CartPage() {
  const { t, i18n } = useTranslation();
  const { user, accessToken } = useAuth();
  const { cart, estimatedSubtotal, updateQuantity, removeItem, clearCart } = useCart();
  const navigate = useNavigate();

  const [kebeles, setKebeles] = useState([]);
  const [kebeleStatus, setKebeleStatus] = useState('loading');
  const [kebeleError, setKebeleError] = useState('');

  const [kebeleId, setKebeleId] = useState(user?.kebele_id || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [notes, setNotes] = useState('');

  // Stable idempotency key per checkout attempt so double-clicks cannot create duplicate orders
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const loadKebeles = useCallback(async () => {
    setKebeleStatus('loading');
    setKebeleError('');
    try {
      const res = await apiRequest('/kebeles');
      setKebeles(res.kebeles || []);
      if (!kebeleId && res.kebeles?.[0]?.id) {
        setKebeleId(user?.kebele_id || res.kebeles[0].id);
      }
      setKebeleStatus('success');
    } catch (err) {
      setKebeleError(err.message);
      setKebeleStatus('error');
    }
  }, [kebeleId, user?.kebele_id]);

  useEffect(() => {
    loadKebeles();
  }, [loadKebeles]);

  const selectedKebele = useMemo(
    () => kebeles.find((k) => k.id === kebeleId) || null,
    [kebeles, kebeleId]
  );

  const deliveryFee = Number(selectedKebele?.delivery_fee || 0);
  const estimatedTotal = estimatedSubtotal + deliveryFee;

  const getKebeleLabel = (k) => {
    if (i18n.language === 'om' && k.name_om) return k.name_om;
    if (i18n.language === 'am' && k.name_am) return k.name_am;
    return k.name;
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/login', { state: { from: '/cart' } });
      return;
    }
    setSubmitError('');
    setSubmitting(true);
    try {
      const res = await apiRequest('/orders', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          kebele_id: kebeleId,
          delivery_address: deliveryAddress.trim(),
          customer_phone: customerPhone.trim(),
          payment_method: paymentMethod,
          idempotency_key: idempotencyKey,
          notes: notes.trim() || null,
          items: cart.items.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
        }),
      });
      clearCart();
      navigate(`/orders/${res.order.id}`);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <EmptyState title={t('cart.emptyTitle')} message={t('cart.emptyMessage')} />
        <div className="text-center">
          <Link
            to="/browse"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-green-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-800"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>{t('nav.browse')}</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <section className="space-y-4 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{t('cart.title')}</h1>
            {cart.farmerName && (
              <p className="text-sm text-green-800">
                {t('cart.farmerLabel')}: <strong>{cart.farmerName}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-semibold text-orange-700 hover:underline"
          >
            {t('cart.clearCart')}
          </button>
        </div>

        <div className="space-y-3">
          {cart.items.map((item) => (
            <article
              key={item.productId}
              className="flex flex-col justify-between gap-3 rounded-xl border border-green-100 bg-white p-4 sm:flex-row sm:items-center"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">{item.name}</h2>
                <p className="text-xs text-slate-600">
                  {item.price.toFixed(2)} {t('products.currency')} / {item.unit}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <div className="flex items-center gap-1 rounded-xl border border-slate-200 p-1">
                  <button
                    type="button"
                    aria-label={t('cart.decreaseQty')}
                    onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-100"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="min-w-8 text-center text-sm font-bold">{item.quantity}</span>
                  <button
                    type="button"
                    aria-label={t('cart.increaseQty')}
                    onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-100"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <span className="min-w-20 text-right text-sm font-bold text-green-800">
                  {(item.price * item.quantity).toFixed(2)} {t('products.currency')}
                </span>

                <button
                  type="button"
                  aria-label={t('cart.removeItem')}
                  onClick={() => removeItem(item.productId)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-orange-600 hover:bg-orange-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-green-100 bg-white p-5 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">{t('cart.checkoutTitle')}</h2>

        {kebeleStatus === 'loading' && (
          <div className="mt-3">
            <LoadingState />
          </div>
        )}
        {kebeleStatus === 'error' && (
          <div className="mt-3">
            <ErrorState message={kebeleError} onRetry={loadKebeles} />
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <form onSubmit={handleCheckout} className="mt-4 space-y-3">
          <div>
            <label htmlFor="co-kebele" className="block text-sm font-semibold text-slate-800">
              {t('auth.kebele')}
            </label>
            <select
              id="co-kebele"
              required
              value={kebeleId}
              onChange={(e) => setKebeleId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
            >
              {kebeles.map((k) => (
                <option key={k.id} value={k.id}>
                  {getKebeleLabel(k)} ({Number(k.delivery_fee).toFixed(2)} {t('products.currency')})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="co-address" className="block text-sm font-semibold text-slate-800">
              {t('cart.deliveryAddress')}
            </label>
            <input
              id="co-address"
              type="text"
              required
              minLength={3}
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="co-phone" className="block text-sm font-semibold text-slate-800">
              {t('auth.phone')}
            </label>
            <input
              id="co-phone"
              type="tel"
              required
              minLength={9}
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="co-pay" className="block text-sm font-semibold text-slate-800">
              {t('cart.paymentMethod')}
            </label>
            <select
              id="co-pay"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
            >
              <option value="cod">{t('cart.payCod')}</option>
              <option value="chapa">{t('cart.payChapa')}</option>
              <option value="wallet">{t('cart.payWallet')}</option>
            </select>
          </div>

          <div>
            <label htmlFor="co-notes" className="block text-sm font-semibold text-slate-800">
              {t('cart.notes')}
            </label>
            <input
              id="co-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5 border-t border-green-100 pt-3 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>{t('cart.subtotal')}</span>
              <span>
                {estimatedSubtotal.toFixed(2)} {t('products.currency')}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>{t('cart.deliveryFee')}</span>
              <span>
                {deliveryFee.toFixed(2)} {t('products.currency')}
              </span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-slate-900">
              <span>{t('cart.total')}</span>
              <span>
                {estimatedTotal.toFixed(2)} {t('products.currency')}
              </span>
            </div>
            <p className="text-xs text-slate-500">{t('cart.serverTotalNote')}</p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-orange-600 px-5 py-3 text-base font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
          >
            {submitting
              ? t('auth.submitting')
              : user
              ? t('cart.placeOrder')
              : t('cart.loginToOrder')}
          </button>
        </form>
      </section>
    </div>
  );
}
