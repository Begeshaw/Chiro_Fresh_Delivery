import { useState } from 'react';
import { Calendar, Check, Heart, ShoppingCart, Sprout, Store } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useFavorites } from '../context/FavoritesContext.jsx';
import { getFreshnessInfo } from '../utils/freshnessLabel.js';

/**
 * Reusable produce card for the customer catalogue with freshness badge,
 * favorite toggle, and single-farmer cart guard.
 */
export function ProductCard({ product }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { addItem, replaceCartWithItem } = useCart();
  const { isFavorite, toggleFavorite } = useFavorites();

  const [justAdded, setJustAdded] = useState(false);
  const [farmerConflict, setFarmerConflict] = useState(false);

  const categoryName =
    (i18n.language === 'om' && product.category?.name_om) ||
    (i18n.language === 'am' && product.category?.name_am) ||
    product.category?.name ||
    '';

  const farmerLabel = product.farmer?.farm_name || product.farmer?.full_name || '';
  const freshness = getFreshnessInfo(product.harvest_date, t);
  const favored = isFavorite(product.id);

  const handleAdd = () => {
    const res = addItem(product, 1);
    if (res.conflict) {
      setFarmerConflict(true);
      return;
    }
    setFarmerConflict(false);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1500);
  };

  const handleReplace = () => {
    replaceCartWithItem(product, 1);
    setFarmerConflict(false);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1500);
  };

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-green-100 bg-white shadow-xs transition hover:border-green-300">
      <div className="relative aspect-4/3 bg-green-50">
        <Link to={`/products/${product.id}`} className="block h-full w-full">
          {product.image_url ? (
            <img
              src={product.image_url}
              alt={product.name}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-green-700/50">
              <Sprout className="h-12 w-12" aria-hidden="true" />
            </div>
          )}
        </Link>

        {freshness.label && (
          <span
            className={`absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-xs ${
              freshness.tone === 'aged'
                ? 'bg-orange-100 text-orange-900'
                : 'bg-green-700 text-white'
            }`}
          >
            {freshness.label}
          </span>
        )}

        {user?.role === 'customer' && (
          <button
            type="button"
            aria-label={favored ? t('favorites.removeBtn') : t('favorites.addBtn')}
            onClick={() => toggleFavorite(product.id)}
            className="absolute top-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-orange-600 shadow-xs hover:bg-white"
          >
            <Heart className={`h-4 w-4 ${favored ? 'fill-orange-600' : ''}`} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <Link
            to={`/products/${product.id}`}
            className="text-base font-bold text-slate-900 hover:text-green-800"
          >
            {product.name}
          </Link>
          {categoryName && (
            <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
              {categoryName}
            </span>
          )}
        </div>

        <p className="mt-1 text-lg font-extrabold text-green-800">
          {Number(product.price).toFixed(2)} {t('products.currency')}{' '}
          <span className="text-xs font-medium text-slate-600">/ {product.unit}</span>
        </p>

        <div className="mt-2 space-y-1 text-xs text-slate-600">
          {farmerLabel && (
            <p className="flex items-center gap-1.5">
              <Store className="h-3.5 w-3.5 text-green-700" aria-hidden="true" />
              <span>{farmerLabel}</span>
            </p>
          )}
          <p className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />
            <span>
              {t('products.harvestedOn')}: {product.harvest_date}
            </span>
          </p>
        </div>

        {farmerConflict && (
          <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50 p-2.5 text-xs text-orange-900">
            <p>{t('cart.singleFarmerWarning')}</p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={handleReplace}
                className="rounded-lg bg-orange-600 px-2.5 py-1 font-semibold text-white hover:bg-orange-700"
              >
                {t('cart.replaceCartBtn')}
              </button>
              <button
                type="button"
                onClick={() => setFarmerConflict(false)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700"
              >
                {t('farmer.cancelEdit')}
              </button>
            </div>
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          <span className="text-xs font-medium text-slate-600">
            {t('products.inStock', { count: product.stock_qty, unit: product.unit })}
          </span>
          <button
            type="button"
            onClick={handleAdd}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-green-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-green-800"
          >
            {justAdded ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>{t('cart.added')}</span>
              </>
            ) : (
              <>
                <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                <span>{t('cart.addToCart')}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
