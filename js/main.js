import { initShell } from './components/layout.js';
import { renderProductCard } from './components/productCard.js';
import { renderEmpty, renderError, renderLoading } from './components/states.js';
import { getLanguage } from './services/i18n.js';
import { listFavoriteIds } from './services/orderService.js';
import { listActiveCategories, listPublicFeedback, listPublicProducts } from './services/productService.js';
import { escapeHtml, getCategoryImage, getLocalizedName } from './utils/formatters.js';

async function initHome() {
  const profile = await initShell();
  const catBox = document.getElementById('home-categories');
  const prodBox = document.getElementById('home-products');
  const fbBox = document.getElementById('home-feedback');

  async function loadCategories() {
    if (!catBox) return;
    renderLoading(catBox);
    try {
      const cats = await listActiveCategories();
      const lang = getLanguage();
      if (!cats.length) {
        renderEmpty(catBox, 'No categories yet');
        return;
      }
      catBox.innerHTML = cats
        .map(
          (c) => `
          <a href="./pages/products.html?category=${encodeURIComponent(c.id)}" class="card card-green" style="display:block;text-align:center;font-weight:700;padding:0.75rem;">
            <img src="${escapeHtml(getCategoryImage(c.slug, './'))}" alt="${escapeHtml(getLocalizedName(c, lang))}" loading="lazy"
              style="width:100%;height:110px;object-fit:cover;border-radius:10px;margin-bottom:0.6rem;" />
            <div style="font-size:0.98rem;color:#0f172a;">${escapeHtml(getLocalizedName(c, lang))}</div>
          </a>
        `
        )
        .join('');
    } catch (err) {
      renderError(catBox, err.message, loadCategories);
    }
  }

  async function loadProducts() {
    if (!prodBox) return;
    renderLoading(prodBox);
    try {
      const [{ products }, favIds] = await Promise.all([
        listPublicProducts({ page: 1, limit: 8 }),
        profile?.role === 'customer' ? listFavoriteIds(profile.id) : Promise.resolve(new Set()),
      ]);
      if (!products.length) {
        renderEmpty(prodBox, 'No produce available right now', 'Check back soon for fresh Chiro harvests.');
        return;
      }
      const grid = document.createElement('div');
      grid.className = 'grid-cards';
      products.forEach((p) => {
        grid.appendChild(
          renderProductCard(p, {
            profile,
            favoriteIds: favIds,
            onFavoriteChanged: loadProducts,
          })
        );
      });
      prodBox.innerHTML = '';
      prodBox.appendChild(grid);
    } catch (err) {
      renderError(prodBox, err.message, loadProducts);
    }
  }

  async function loadFeedback() {
    if (!fbBox) return;
    const rows = await listPublicFeedback(6);
    if (!rows.length) {
      renderEmpty(fbBox, 'No customer reviews yet', 'Ratings from verified delivered orders appear here.');
      return;
    }
    fbBox.innerHTML = `
      <div class="grid-3">
        ${rows
          .map(
            (r) => `
          <article class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.4rem;">
              <strong>${escapeHtml(r.customer_name)}</strong>
              <span class="badge badge-orange">${'★'.repeat(r.rating)} (${r.rating}/5)</span>
            </div>
            <p class="text-muted" style="font-size:0.85rem;margin:0;">${escapeHtml(r.comment || 'Great fresh produce!')}</p>
            <p class="text-green" style="font-size:0.75rem;margin:0.5rem 0 0;font-weight:700;">${escapeHtml(r.farm_name)}</p>
          </article>
        `
          )
          .join('')}
      </div>
    `;
  }

  await Promise.all([loadCategories(), loadProducts(), loadFeedback()]);
  window.addEventListener('chiro:lang-changed', () => {
    loadCategories();
    loadProducts();
  });

  initLeftPromoPopup();
}

function initLeftPromoPopup() {
  const popup = document.getElementById('left-promo-popup');
  const closeBtn = document.getElementById('left-promo-close');
  const shopBtn = document.getElementById('left-promo-shop-btn');
  if (!popup) return;

  const DISMISS_KEY = 'chiro_left_promo_closed_v1';
  let dismissed = false;
  try {
    dismissed = sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    dismissed = false;
  }
  if (dismissed) return;

  const timer = setTimeout(() => {
    popup.classList.remove('hidden');
    popup.classList.add('is-visible');
  }, 2400);

  const dismiss = () => {
    clearTimeout(timer);
    popup.classList.remove('is-visible');
    popup.classList.add('hidden');
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage privacy restrictions
    }
  };

  closeBtn?.addEventListener('click', dismiss);

  shopBtn?.addEventListener('click', (e) => {
    const target = document.getElementById('home-products-section');
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}

initHome();
