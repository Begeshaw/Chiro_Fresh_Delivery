/**
 * Escapes HTML special characters to prevent XSS in template-rendered views.
 */
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatEtb(amount) {
  return `${Number(amount || 0).toFixed(2)} ETB`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  return String(iso).slice(0, 10);
}

export function getBasePath() {
  const path = window.location.pathname.replace(/\\/g, '/');
  if (path.includes('/pages/customer/') || path.includes('/pages/farmer/') || path.includes('/pages/delivery/') || path.includes('/pages/admin/')) {
    return '../../';
  }
  if (path.includes('/pages/')) {
    return '../';
  }
  return './';
}

export function getLocalizedName(item, lang) {
  if (!item) return '';
  if (lang === 'om' && item.name_om) return item.name_om;
  if (lang === 'am' && item.name_am) return item.name_am;
  return item.name || '';
}
