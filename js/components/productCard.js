import { addToCart, replaceCartWithProduct } from '../services/cartService.js';
import { getLanguage, t } from '../services/i18n.js';
import { toggleFavorite } from '../services/orderService.js';
import { escapeHtml, formatEtb, getBasePath, getLocalizedName } from '../utils/formatters.js';
import { getFreshnessInfo } from '../utils/freshness.js';
import { icon } from './icons.js';
import { confirmDialog, showToast } from './toast.js';

export function renderProductCard(product, { profile = null, favoriteIds = new Set(), onFavoriteChanged = null } = {}) {
  const base = getBasePath();
  const lang = getLanguage();
  const catLabel = getLocalizedName(product.category, lang);
  const farmerLabel = product.farmer?.farm_name || product.farmer?.full_name || 'Chiro Farm';
  const fresh = getFreshnessInfo(product.harvest_date);
  const isFav = favoriteIds.has(product.id);

  const card = document.createElement('article');
  card.className = 'product-card';
  card.innerHTML = `
    <div class="product-media">
      <a href="${base}pages/product-detail.html?id=${encodeURIComponent(product.id)}" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;">
        ${
          product.image_url
            ? `<img src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.name)}" loading="lazy" />`
            : `<span class="text-green">${icon('sprout', 44)}</span>`
        }
      </a>
      ${fresh.label ? `<span class="fresh-pill ${fresh.aged ? 'aged' : ''}">${escapeHtml(fresh.label)}</span>` : ''}
      ${
        profile?.role === 'customer'
          ? `<button type="button" class="fav-btn" aria-label="Favorite" data-fav-btn>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="${isFav ? '#ea580c' : 'none'}" stroke="#ea580c" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
            </button>`
          : ''
      }
    </div>
    <div class="product-body">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;">
        <a href="${base}pages/product-detail.html?id=${encodeURIComponent(product.id)}" style="font-weight:700;font-size:1rem;">${escapeHtml(product.name)}</a>
        ${catLabel ? `<span class="badge badge-green">${escapeHtml(catLabel)}</span>` : ''}
      </div>
      <div class="product-price">${formatEtb(product.price)} <span style="font-size:0.78rem;font-weight:500;color:#64748b;">/ ${escapeHtml(product.unit)}</span></div>
      <div class="text-muted" style="font-size:0.8rem;">${escapeHtml(farmerLabel)}</div>
      <div class="text-muted" style="font-size:0.78rem;">${product.stock_qty} ${escapeHtml(product.unit)} ${escapeHtml(t('products.inStock'))}</div>
      <div style="margin-top:auto;padding-top:0.65rem;display:flex;gap:0.5rem;">
        <a href="${base}pages/product-detail.html?id=${encodeURIComponent(product.id)}" class="btn btn-outline btn-sm" style="flex:1;">${escapeHtml(t('products.viewDetails'))}</a>
        <button type="button" class="btn btn-primary btn-sm" style="flex:1;" data-add-btn>${escapeHtml(t('products.addToCart'))}</button>
      </div>
    </div>
  `;

  card.querySelector('[data-add-btn]')?.addEventListener('click', async () => {
    const res = addToCart(product, 1);
    if (res.conflict) {
      const ok = await confirmDialog({
        title: 'Single-Farmer Cart',
        message: t('products.singleFarmerWarn'),
        confirmLabel: 'Replace Cart',
        cancelLabel: t('common.cancel'),
      });
      if (ok) {
        replaceCartWithProduct(product, 1);
        showToast(`${product.name} — ${t('products.added')}`);
      }
      return;
    }
    showToast(`${product.name} — ${t('products.added')}`);
  });

  card.querySelector('[data-fav-btn]')?.addEventListener('click', async () => {
    try {
      const next = await toggleFavorite(profile.id, product.id, isFav);
      showToast(next ? 'Saved to favorites' : 'Removed from favorites');
      if (onFavoriteChanged) onFavoriteChanged();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  return card;
}
