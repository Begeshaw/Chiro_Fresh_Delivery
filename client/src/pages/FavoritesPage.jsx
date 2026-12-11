import { useTranslation } from 'react-i18next';
import { ProductCard } from '../components/ProductCard.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useFavorites } from '../context/FavoritesContext.jsx';

export default function FavoritesPage() {
  const { t } = useTranslation();
  const { favorites, status, error, refresh } = useFavorites();

  const products = favorites
    .map((f) => f.product)
    .filter((p) => p && p.is_active && p.stock_qty > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('favorites.title')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('favorites.subtitle')}</p>
      </div>

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={refresh} />}
      {status !== 'loading' && status !== 'error' && products.length === 0 && (
        <EmptyState title={t('favorites.emptyTitle')} message={t('favorites.emptyMessage')} />
      )}

      {products.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
