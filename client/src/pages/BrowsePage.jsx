import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ProductCard } from '../components/ProductCard.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function BrowsePage() {
  const { t, i18n } = useTranslation();

  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sort, setSort] = useState('freshness');
  const [page, setPage] = useState(1);

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/categories')
      .then((res) => setCategories(res.categories || []))
      .catch(() => setCategories([]));
  }, []);

  const loadProducts = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '12',
        sort,
      });
      if (appliedQuery) params.set('q', appliedQuery);
      if (categoryId) params.set('category_id', categoryId);

      const res = await apiRequest(`/products?${params.toString()}`);
      setProducts(res.products || []);
      setPagination(res.pagination || { page: 1, totalPages: 1, total: 0 });
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [appliedQuery, categoryId, page, sort]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedQuery(searchInput.trim());
  };

  const getCategoryLabel = (cat) => {
    if (i18n.language === 'om' && cat.name_om) return cat.name_om;
    if (i18n.language === 'am' && cat.name_am) return cat.name_am;
    return cat.name;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">{t('products.browseTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('products.browseSubtitle')}</p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-green-100 bg-green-50/40 p-4 sm:flex-row sm:items-center">
        <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
          <label htmlFor="product-search" className="sr-only">
            {t('products.searchPlaceholder')}
          </label>
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="product-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('products.searchPlaceholder')}
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
            />
          </div>
          <button
            type="submit"
            className="min-h-11 rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800"
          >
            {t('products.searchBtn')}
          </button>
        </form>

        <div className="flex items-center gap-2">
          <label htmlFor="product-sort" className="text-xs font-semibold text-slate-700">
            {t('products.sortLabel')}
          </label>
          <select
            id="product-sort"
            value={sort}
            onChange={(e) => {
              setPage(1);
              setSort(e.target.value);
            }}
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-green-700 focus:outline-none"
          >
            <option value="freshness">{t('products.sortFreshness')}</option>
            <option value="price_asc">{t('products.sortPriceAsc')}</option>
            <option value="price_desc">{t('products.sortPriceDesc')}</option>
          </select>
        </div>
      </div>

      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setCategoryId('');
            }}
            className={`min-h-10 rounded-full px-4 py-1.5 text-sm font-semibold transition ${
              categoryId === ''
                ? 'bg-green-700 text-white'
                : 'border border-green-200 bg-white text-slate-700 hover:bg-green-50'
            }`}
          >
            {t('products.allCategories')}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setPage(1);
                setCategoryId(cat.id);
              }}
              className={`min-h-10 rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                categoryId === cat.id
                  ? 'bg-green-700 text-white'
                  : 'border border-green-200 bg-white text-slate-700 hover:bg-green-50'
              }`}
            >
              {getCategoryLabel(cat)}
            </button>
          ))}
        </div>
      )}

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={loadProducts} />}
      {status === 'success' && products.length === 0 && (
        <EmptyState title={t('products.emptyTitle')} message={t('products.emptyMessage')} />
      )}

      {status === 'success' && products.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-green-100 pt-4">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t('products.prevPage')}</span>
            </button>

            <span className="text-sm font-medium text-slate-700">
              {t('products.pageInfo', {
                page: pagination.page,
                totalPages: pagination.totalPages,
              })}
            </span>

            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <span>{t('products.nextPage')}</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
