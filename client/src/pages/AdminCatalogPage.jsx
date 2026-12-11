import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, PlusCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function AdminCatalogPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();

  const [categories, setCategories] = useState([]);
  const [kebeles, setKebeles] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');

  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [kebName, setKebName] = useState('');
  const [kebFee, setKebFee] = useState('30');

  const loadAll = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const [catRes, kebRes] = await Promise.all([
        apiRequest('/admin/categories', { token: accessToken }),
        apiRequest('/admin/kebeles', { token: accessToken }),
      ]);
      setCategories(catRes.categories || []);
      setKebeles(kebRes.kebeles || []);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    setFormError('');
    try {
      await apiRequest('/admin/categories', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          name: catName.trim(),
          slug: catSlug.trim().toLowerCase(),
        }),
      });
      setCatName('');
      setCatSlug('');
      await loadAll();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const handleCreateKebele = async (e) => {
    e.preventDefault();
    setFormError('');
    try {
      await apiRequest('/admin/kebeles', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          name: kebName.trim(),
          delivery_fee: Number(kebFee),
        }),
      });
      setKebName('');
      setKebFee('30');
      await loadAll();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const toggleKebeleActive = async (k) => {
    try {
      await apiRequest(`/admin/kebeles/${k.id}`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ is_active: !k.is_active }),
      });
      await loadAll();
    } catch (err) {
      setFormError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('admin.catalogTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('admin.catalogSubtitle')}</p>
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
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-4 rounded-2xl border border-green-100 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">{t('admin.categoriesTitle')}</h2>

            <form onSubmit={handleCreateCategory} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                required
                placeholder={t('admin.categoryNamePlaceholder')}
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder={t('admin.categorySlugPlaceholder')}
                value={catSlug}
                onChange={(e) => setCatSlug(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:w-36"
              />
              <button
                type="submit"
                className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl bg-green-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-green-800"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span>{t('admin.addBtn')}</span>
              </button>
            </form>

            <ul className="space-y-2">
              {categories.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-green-50/30 px-3 py-2 text-sm"
                >
                  <span className="font-semibold text-slate-900">{c.name}</span>
                  <span className="text-xs text-slate-500">{c.slug}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-4 rounded-2xl border border-green-100 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">{t('admin.kebelesTitle')}</h2>

            <form onSubmit={handleCreateKebele} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                required
                placeholder={t('admin.kebeleNamePlaceholder')}
                value={kebName}
                onChange={(e) => setKebName(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                min="0"
                step="1"
                required
                value={kebFee}
                onChange={(e) => setKebFee(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:w-28"
              />
              <button
                type="submit"
                className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl bg-green-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-green-800"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span>{t('admin.addBtn')}</span>
              </button>
            </form>

            <ul className="space-y-2">
              {kebeles.map((k) => (
                <li
                  key={k.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-green-50/30 px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{k.name}</p>
                    <p className="text-xs text-slate-600">
                      {Number(k.delivery_fee).toFixed(2)} {t('products.currency')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleKebeleActive(k)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      k.is_active
                        ? 'bg-green-100 text-green-800'
                        : 'bg-orange-100 text-orange-900'
                    }`}
                  >
                    {k.is_active ? t('admin.activeTag') : t('admin.inactiveTag')}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
