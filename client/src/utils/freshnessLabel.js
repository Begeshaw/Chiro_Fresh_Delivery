/**
 * Computes human-readable freshness label and badge style from a harvest date (YYYY-MM-DD).
 */
export function getFreshnessInfo(harvestDateStr, t) {
  if (!harvestDateStr) {
    return { label: '', tone: 'green' };
  }

  const today = new Date();
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const parts = String(harvestDateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { label: harvestDateStr, tone: 'green' };
  }

  const harvestUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const diffDays = Math.max(0, Math.round((todayUtc - harvestUtc) / (1000 * 60 * 60 * 24)));

  if (diffDays === 0) {
    return { label: t('products.harvestedToday'), tone: 'fresh' };
  }
  if (diffDays === 1) {
    return { label: t('products.harvestedYesterday'), tone: 'fresh' };
  }
  return {
    label: t('products.harvestedDaysAgo', { count: diffDays }),
    tone: diffDays <= 3 ? 'good' : 'aged',
  };
}
