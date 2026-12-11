import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  MapPin,
  PackageCheck,
  ShoppingCart,
  Sprout,
  Store,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useCart } from '../context/CartContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function ProductDetailPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const { addItem, replaceCartWithItem } = useCart();

  const [product, setProduct] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const [farmerConflict, setFarmerConflict] = useState(false);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const loadProduct = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest(`/products/${id}`);
      setProduct(res.product);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [id]);

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  if (status === 'loading') return <LoadingState />;
  if (status === 'error') return <ErrorState message={error} onRetry={loadProduct} />;
  if (!product) return null;

  const categoryName =
    (i18n.language === 'om' && product.category?.name_om) ||
    (i18n.language === 'am' && product.category?.name_am) ||
    product.category?.name;

  const handleAdd = () => {
    const res = addItem(product, quantity);
    if (res.conflict) {
      setFarmerConflict(true);
      return;
    }
    setFarmerConflict(false);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1500);
  };

  return (
    <div className="space-y-6">
      <Link
        to="/browse"
        className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-green-800 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>{t('products.backToBrowse')}</span>
      </Link>

      <div className="grid grid-cols-1 gap-6 rounded-2xl border border-green-100 bg-white p-4 sm:p-6 md:grid-cols-2">
        <div className="aspect-4/3 overflow-hidden rounded-xl bg-green-50">
          {product.image_url ? (
            <img
              src={product.image_url}
              alt={product.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-green-700/50">
              <Sprout className="h-16 w-16" aria-hidden="true" />
            </div>
          )}
        </div>

        <div className="flex flex-col space-y-4">
          {categoryName && (
            <span className="w-fit rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800">
              {categoryName}
            </span>
          )}

          <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">{product.name}</h1>

          <p className="text-2xl font-extrabold text-green-800">
            {Number(product.price).toFixed(2)} {t('products.currency')}{' '}
            <span className="text-sm font-medium text-slate-600">/ {product.unit}</span>
          </p>

          {product.description && (
            <p className="text-sm leading-relaxed text-slate-700">{product.description}</p>
          )}

          <div className="space-y-2 rounded-xl border border-green-100 bg-green-50/40 p-4 text-sm text-slate-700">
            <p className="flex items-center gap-2">
              <Store className="h-4 w-4 text-green-700" aria-hidden="true" />
              <span>{product.farmer?.farm_name || product.farmer?.full_name}</span>
            </p>
            {product.farmer?.farm_location && (
              <p className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-green-700" aria-hidden="true" />
                <span>{product.farmer.farm_location}</span>
              </p>
            )}
            <p className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-orange-600" aria-hidden="true" />
              <span>
                {t('products.harvestedOn')}: {product.harvest_date}
              </span>
            </p>
            <p className="flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-green-700" aria-hidden="true" />
              <span>{t('products.inStock', { count: product.stock_qty, unit: product.unit })}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="detail-qty" className="text-sm font-semibold text-slate-800">
              {t('cart.quantity')}
            </label>
            <input
              id="detail-qty"
              type="number"
              min="1"
              max={product.stock_qty}
              value={quantity}
              onChange={(e) =>
                setQuantity(Math.min(product.stock_qty, Math.max(1, Number(e.target.value) || 1)))
              }
              className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-center text-base font-semibold"
            />
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-green-700 px-5 py-3 text-base font-semibold text-white hover:bg-green-800"
            >
              {justAdded ? (
                <>
                  <Check className="h-5 w-5" aria-hidden="true" />
                  <span>{t('cart.added')}</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="h-5 w-5" aria-hidden="true" />
                  <span>{t('cart.addToCart')}</span>
                </>
              )}
            </button>
          </div>

          {farmerConflict && (
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs text-orange-900">
              <p>{t('cart.singleFarmerWarning')}</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    replaceCartWithItem(product, quantity);
                    setFarmerConflict(false);
                    setJustAdded(true);
                  }}
                  className="rounded-lg bg-orange-600 px-3 py-1.5 font-semibold text-white"
                >
                  {t('cart.replaceCartBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setFarmerConflict(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
                >
                  {t('farmer.cancelEdit')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
