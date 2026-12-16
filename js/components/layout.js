import { supabase } from '../config/supabaseClient.js';
import { getCurrentProfile, getDashboardUrl, signOut } from '../services/authService.js';
import { getCartCount } from '../services/cartService.js';
import { applyTranslations, getLanguage, LANGUAGES, setLanguage, t } from '../services/i18n.js';
import { listNotifications, markNotificationRead } from '../services/orderService.js';
import { escapeHtml, getBasePath } from '../utils/formatters.js';
import { icon } from './icons.js';

export async function initShell() {
  const base = getBasePath();
  const lang = getLanguage();
  document.documentElement.lang = lang;

  const profile = await getCurrentProfile();
  const headerEl = document.getElementById('site-header');
  const footerEl = document.getElementById('site-footer');

  if (headerEl) {
    headerEl.className = 'site-header';
    headerEl.innerHTML = `
      <div class="container nav-bar">
        <a href="${base}index.html" class="brand-link">
          <span class="brand-icon">${icon('sprout', 22)}</span>
          <span>
            <span class="brand-title">${escapeHtml(t('appName'))}</span>
            <span class="brand-city">${escapeHtml(t('appCity'))}</span>
          </span>
        </a>

        <button type="button" class="mobile-menu-btn" id="mobile-menu-toggle" aria-label="Menu">
          ${icon('menu', 20)}
        </button>

        <nav class="nav-links" id="main-nav-links">
          <a class="nav-link" href="${base}index.html" data-i18n="nav.home">${escapeHtml(t('nav.home'))}</a>
          <a class="nav-link" href="${base}pages/products.html" data-i18n="nav.products">${escapeHtml(t('nav.products'))}</a>
          <a class="nav-link" href="${base}pages/market-board.html" data-i18n="nav.marketBoard">${escapeHtml(t('nav.marketBoard'))}</a>
          <a class="nav-link" href="${base}pages/about.html" data-i18n="nav.about">${escapeHtml(t('nav.about'))}</a>
          <a class="nav-link" href="${base}pages/contact.html" data-i18n="nav.contact">${escapeHtml(t('nav.contact'))}</a>
        </nav>

        <div class="nav-actions">
          <select id="lang-switcher" class="form-control" style="min-height:2.25rem;padding:0.25rem 0.5rem;width:auto;font-size:0.82rem;" aria-label="${escapeHtml(t('nav.language'))}">
            ${LANGUAGES.map((l) => `<option value="${l.code}" ${l.code === lang ? 'selected' : ''}>${escapeHtml(l.label)}</option>`).join('')}
          </select>

          <a href="${base}pages/customer/cart.html" class="btn btn-outline btn-sm" id="nav-cart-link">
            ${icon('cart', 16)}
            <span data-i18n="nav.cart">${escapeHtml(t('nav.cart'))}</span>
            <span class="badge badge-orange" id="nav-cart-badge">${getCartCount()}</span>
          </a>

          ${
            profile
              ? `
            <div style="position:relative;">
              <button type="button" class="btn btn-ghost btn-sm" id="notif-toggle-btn" aria-label="Notifications">
                ${icon('bell', 18)}
                <span class="badge badge-orange hidden" id="notif-badge">0</span>
              </button>
              <div id="notif-dropdown" class="card hidden" style="position:absolute;right:0;top:110%;width:18rem;z-index:50;padding:0.75rem;box-shadow:var(--shadow-md);"></div>
            </div>
            <a href="${getDashboardUrl(profile.role)}" class="btn btn-primary btn-sm">
              ${icon('user', 16)}
              <span data-i18n="nav.dashboard">${escapeHtml(t('nav.dashboard'))}</span>
            </a>
            <button type="button" class="btn btn-accent btn-sm" id="nav-logout-btn" data-i18n="nav.logout">${escapeHtml(t('nav.logout'))}</button>
          `
              : `
            <a href="${base}pages/login.html" class="btn btn-outline btn-sm" data-i18n="nav.login">${escapeHtml(t('nav.login'))}</a>
            <a href="${base}pages/register.html" class="btn btn-accent btn-sm" data-i18n="nav.register">${escapeHtml(t('nav.register'))}</a>
          `
          }
        </div>
      </div>
    `;

    headerEl.querySelector('#mobile-menu-toggle')?.addEventListener('click', () => {
      headerEl.querySelector('#main-nav-links')?.classList.toggle('open');
    });

    headerEl.querySelector('#lang-switcher')?.addEventListener('change', (e) => {
      setLanguage(e.target.value);
    });

    headerEl.querySelector('#nav-logout-btn')?.addEventListener('click', signOut);

    if (profile) {
      setupNotifications(headerEl, profile.id, base);
    }

    window.addEventListener('chiro:cart-changed', () => {
      const badge = document.getElementById('nav-cart-badge');
      if (badge) badge.textContent = String(getCartCount());
    });
  }

  if (footerEl) {
    footerEl.className = 'site-footer';
    footerEl.innerHTML = `
      <div class="container">
        <div class="footer-grid">
          <div>
            <h3 class="footer-heading">${escapeHtml(t('appName'))}</h3>
            <p class="text-muted" style="font-size:0.85rem;margin:0;">${escapeHtml(t('home.heroDesc'))}</p>
          </div>
          <div>
            <h3 class="footer-heading">Platform</h3>
            <ul class="footer-links">
              <li><a href="${base}pages/products.html">${escapeHtml(t('nav.products'))}</a></li>
              <li><a href="${base}pages/market-board.html">${escapeHtml(t('nav.marketBoard'))}</a></li>
              <li><a href="${base}pages/about.html">${escapeHtml(t('nav.about'))}</a></li>
              <li><a href="${base}pages/contact.html">${escapeHtml(t('nav.contact'))}</a></li>
            </ul>
          </div>
          <div>
            <h3 class="footer-heading">Accounts</h3>
            <ul class="footer-links">
              <li><a href="${base}pages/login.html">${escapeHtml(t('nav.login'))}</a></li>
              <li><a href="${base}pages/register.html">${escapeHtml(t('nav.register'))}</a></li>
              <li><a href="${base}pages/customer/cart.html">${escapeHtml(t('nav.cart'))}</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <span>${escapeHtml(t('appCity'))}</span>
          <span>${escapeHtml(t('footerCredit'))}</span>
        </div>
      </div>
    `;
  }

  applyTranslations();
  return profile;
}

async function setupNotifications(headerEl, userId, base) {
  const btn = headerEl.querySelector('#notif-toggle-btn');
  const badge = headerEl.querySelector('#notif-badge');
  const dropdown = headerEl.querySelector('#notif-dropdown');
  if (!btn || !badge || !dropdown) return;

  async function refresh() {
    const items = await listNotifications(userId);
    const unread = items.filter((n) => !n.is_read).length;
    badge.textContent = String(unread);
    badge.classList.toggle('hidden', unread === 0);

    if (!items.length) {
      dropdown.innerHTML = `<p class="text-muted" style="font-size:0.82rem;margin:0.5rem 0;text-align:center;">No notifications yet.</p>`;
      return;
    }

    dropdown.innerHTML = items
      .map(
        (n) => `
      <div data-notif-id="${n.id}" style="padding:0.55rem;border-radius:0.5rem;margin-bottom:0.35rem;cursor:pointer;background:${n.is_read ? '#f8fafc' : '#f0fdf4'};">
        <strong style="font-size:0.8rem;display:block;">${escapeHtml(n.title)}</strong>
        <span style="font-size:0.76rem;color:#475569;display:block;">${escapeHtml(n.body)}</span>
        ${
          n.related_order_id
            ? `<a href="${base}pages/customer/order-detail.html?id=${encodeURIComponent(n.related_order_id)}" style="font-size:0.75rem;color:#15803d;font-weight:700;">View order</a>`
            : ''
        }
      </div>
    `
      )
      .join('');

    dropdown.querySelectorAll('[data-notif-id]').forEach((el) => {
      el.addEventListener('click', async () => {
        await markNotificationRead(el.getAttribute('data-notif-id'));
        refresh();
      });
    });
  }

  btn.addEventListener('click', () => dropdown.classList.toggle('hidden'));
  await refresh();

  if (supabase) {
    supabase
      .channel(`notif-vanilla-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        () => refresh()
      )
      .subscribe();
  }
}
