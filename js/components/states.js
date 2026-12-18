import { t } from '../services/i18n.js';
import { escapeHtml } from '../utils/formatters.js';

export function renderLoading(container, message) {
  container.innerHTML = `
    <div class="state-box state-loading" role="status">
      <div class="spinner"></div>
      <p style="margin:0;font-weight:600;">${escapeHtml(message || t('common.loading'))}</p>
    </div>
  `;
}

export function renderEmpty(container, title, message = '') {
  container.innerHTML = `
    <div class="state-box">
      <h3 style="margin:0 0 0.35rem;font-size:1rem;">${escapeHtml(title || t('common.empty'))}</h3>
      ${message ? `<p class="text-muted" style="margin:0;font-size:0.88rem;">${escapeHtml(message)}</p>` : ''}
    </div>
  `;
}

export function renderError(container, message, onRetry) {
  container.innerHTML = `
    <div class="state-box state-error" role="alert">
      <h3 style="margin:0 0 0.35rem;font-size:1rem;color:#0c4a6e;">Something went wrong</h3>
      <p style="margin:0 0 1rem;font-size:0.88rem;color:#0369a1;">${escapeHtml(message)}</p>
      ${onRetry ? `<button type="button" class="btn btn-accent btn-sm" data-retry>${escapeHtml(t('common.retry'))}</button>` : ''}
    </div>
  `;
  if (onRetry) {
    container.querySelector('[data-retry]')?.addEventListener('click', onRetry);
  }
}
