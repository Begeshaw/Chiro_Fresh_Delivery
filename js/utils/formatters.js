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

const CATEGORY_IMAGES = {
  vegetables: 'assets/images/products/tomatoes.jpg',
  fruits: 'assets/images/products/mangoes.jpg',
  'root-bulb-crops': 'assets/images/products/onions.jpg',
  'leafy-greens': 'assets/images/products/leafy-greens.jpg',
  'tropical-citrus': 'assets/images/products/papaya.jpg',
  'peppers-chili': 'assets/images/products/green-chili.jpg',
};

export function getCategoryImage(slug, base = './') {
  const rel = CATEGORY_IMAGES[slug] || 'assets/images/hero-produce.jpg';
  return `${base}${rel}`;
}

export function getProductImageUrl(product, base = './') {
  if (product?.image_url) return product.image_url;
  const name = String(product?.name || '').toLowerCase();
  if (name.includes('tomato')) return `${base}assets/images/products/tomatoes.jpg`;
  if (name.includes('onion') || name.includes('potato') || name.includes('carrot') || name.includes('garlic')) {
    return `${base}assets/images/products/onions.jpg`;
  }
  if (name.includes('chili') || name.includes('qarya') || name.includes('pepper')) {
    return `${base}assets/images/products/green-chili.jpg`;
  }
  if (name.includes('cabbage') || name.includes('kale') || name.includes('gomen') || name.includes('spinach') || name.includes('lettuce')) {
    return `${base}assets/images/products/leafy-greens.jpg`;
  }
  if (name.includes('mango') || name.includes('banana') || name.includes('apple')) {
    return `${base}assets/images/products/mangoes.jpg`;
  }
  if (name.includes('papaya') || name.includes('orange') || name.includes('lemon') || name.includes('avocado')) {
    return `${base}assets/images/products/papaya.jpg`;
  }
  if (product?.category?.slug && CATEGORY_IMAGES[product.category.slug]) {
    return `${base}${CATEGORY_IMAGES[product.category.slug]}`;
  }
  return `${base}assets/images/hero-produce.jpg`;
}
