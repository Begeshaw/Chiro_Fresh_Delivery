import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, Edit3, ImagePlus, PlusCircle, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';
import { validateAndCompressImage } from '../utils/imageCompression.js';

const UNITS = ['kg', 'gram', 'liter', 'bunch', 'piece', 'quintal', 'crate'];

const INITIAL_FORM = {
  name: '',
  category_id: '',
  description: '',
  unit: 'kg',
  price: '',
  stock_qty: '',
  low_stock_threshold: '5',
  harvest_date: new Date().toISOString().slice(0, 10),
  image_url: '',
  is_active: true,
};

export default function FarmerProductsPage() {
  const { t, i18n } = useTranslation();
  const { accessToken } = useAuth();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadData = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const [prodRes, catRes] = await Promise.all([
        apiRequest('/farmer/products', { token: accessToken }),
        apiRequest('/categories'),
      ]);
      setProducts(prodRes.products || []);
      setCategories(catRes.categories || []);
      setForm((prev) => ({
        ...prev,
        category_id: prev.category_id || catRes.categories?.[0]?.id || '',
      }));
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleImagePick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setUploadingImage(true);
    try {
      const compressed = await validateAndCompressImage(file);
      const signed = await apiRequest('/farmer/products/upload-url', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          mime_type: compressed.type,
          file_size: compressed.size,
        }),
      });

      const uploadRes = await fetch(signed.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': compressed.type },
        body: compressed,
      });

      if (!uploadRes.ok) {
        throw new Error('Image upload to storage failed');
      }

      setForm((prev) => ({ ...prev, image_url: signed.publicUrl || '' }));
    } catch (err) {
      setFormError(err.message);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        price: Number(form.price),
        stock_qty: Number(form.stock_qty),
        low_stock_threshold: Number(form.low_stock_threshold),
        image_url: form.image_url || null,
      };

      if (editingId) {
        await apiRequest(`/farmer/products/${editingId}`, {
          method: 'PATCH',
          token: accessToken,
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/farmer/products', {
          method: 'POST',
          token: accessToken,
          body: JSON.stringify(payload),
        });
      }

      setEditingId(null);
      setForm({ ...INITIAL_FORM, category_id: categories[0]?.id || '' });
      await loadData();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (product) => {
    setEditingId(product.id);
    setForm({
      name: product.name,
      category_id: product.category_id,
      description: product.description || '',
      unit: product.unit,
      price: String(product.price),
      stock_qty: String(product.stock_qty),
      low_stock_threshold: String(product.low_stock_threshold ?? 5),
      harvest_date: product.harvest_date,
      image_url: product.image_url || '',
      is_active: product.is_active,
    });
  };

  const handleDelete = async (id) => {
    try {
      await apiRequest(`/farmer/products/${id}`, {
        method: 'DELETE',
        token: accessToken,
      });
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const getCategoryLabel = (cat) => {
    if (i18n.language === 'om' && cat.name_om) return cat.name_om;
    if (i18n.language === 'am' && cat.name_am) return cat.name_am;
    return cat.name;
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('farmer.productsTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('farmer.productsSubtitle')}</p>
      </div>

      <section className="rounded-2xl border border-green-100 bg-white p-5 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          {editingId ? t('farmer.editProduct') : t('farmer.addProduct')}
        </h2>

        {formError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="fp-name" className="block text-sm font-semibold text-slate-800">
              {t('farmer.productName')}
            </label>
            <input
              id="fp-name"
              type="text"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-green-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="fp-cat" className="block text-sm font-semibold text-slate-800">
              {t('farmer.category')}
            </label>
            <select
              id="fp-cat"
              required
              value={form.category_id}
              onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-green-700 focus:outline-none"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCategoryLabel(c)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fp-price" className="block text-sm font-semibold text-slate-800">
              {t('farmer.priceEtb')}
            </label>
            <input
              id="fp-price"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-green-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fp-unit" className="block text-sm font-semibold text-slate-800">
                {t('farmer.unit')}
              </label>
              <select
                id="fp-unit"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="fp-stock" className="block text-sm font-semibold text-slate-800">
                {t('farmer.stockQty')}
              </label>
              <input
                id="fp-stock"
                type="number"
                min="0"
                required
                value={form.stock_qty}
                onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="fp-harvest" className="block text-sm font-semibold text-slate-800">
              {t('farmer.harvestDate')}
            </label>
            <input
              id="fp-harvest"
              type="date"
              required
              value={form.harvest_date}
              onChange={(e) => setForm({ ...form, harvest_date: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="fp-image" className="block text-sm font-semibold text-slate-800">
              {t('farmer.photoUpload')}
            </label>
            <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-green-400 bg-green-50/50 px-3.5 py-2 text-sm font-medium text-green-900 hover:bg-green-50">
              <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{uploadingImage ? t('auth.submitting') : t('farmer.choosePhotoHint')}</span>
              <input
                id="fp-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImagePick}
                className="sr-only"
              />
            </label>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="fp-desc" className="block text-sm font-semibold text-slate-800">
              {t('farmer.description')}
            </label>
            <textarea
              id="fp-desc"
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={submitting || uploadingImage}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-green-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>
                {submitting
                  ? t('auth.submitting')
                  : editingId
                  ? t('farmer.saveProduct')
                  : t('farmer.addProduct')}
              </span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm({ ...INITIAL_FORM, category_id: categories[0]?.id || '' });
                }}
                className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('farmer.cancelEdit')}
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">{t('farmer.myListings')}</h2>

        {status === 'success' &&
          products.some((p) => p.stock_qty > 0 && p.stock_qty <= (p.low_stock_threshold ?? 5)) && (
            <div className="flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3.5 text-sm text-orange-900">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden="true" />
              <div>
                <p className="font-bold">{t('farmer.lowStockAlertTitle')}</p>
                <p className="text-xs text-orange-800">{t('farmer.lowStockAlertDesc')}</p>
              </div>
            </div>
          )}

        {status === 'loading' && <LoadingState />}
        {status === 'error' && <ErrorState message={error} onRetry={loadData} />}
        {status === 'success' && products.length === 0 && (
          <EmptyState title={t('farmer.noListingsTitle')} message={t('farmer.noListingsDesc')} />
        )}

        {status === 'success' && products.length > 0 && (
          <div className="space-y-3">
            {products.map((product) => {
              const isLowStock =
                product.stock_qty > 0 && product.stock_qty <= (product.low_stock_threshold ?? 5);
              return (
                <article
                  key={product.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-green-100 bg-white p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{product.name}</h3>
                      {product.stock_qty === 0 && (
                        <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-900">
                          {t('farmer.soldOutBadge')}
                        </span>
                      )}
                      {isLowStock && (
                        <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-900">
                          {t('farmer.lowStockBadge')}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {Number(product.price).toFixed(2)} {t('products.currency')} / {product.unit} ·{' '}
                      {t('products.inStock', { count: product.stock_qty, unit: product.unit })} ·{' '}
                      {product.harvest_date}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleEdit(product)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-green-700 px-3 py-1.5 text-xs font-semibold text-green-800 hover:bg-green-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('farmer.editBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(product.id)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-900 hover:bg-orange-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('farmer.deleteBtn')}</span>
                    </button>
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
