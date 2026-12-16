import { t } from '../services/i18n.js';

export function getFreshnessInfo(harvestDateStr) {
  if (!harvestDateStr) return { label: '', aged: false };
  const today = new Date();
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const parts = String(harvestDateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { label: harvestDateStr, aged: false };
  }
  const harvestUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const diff = Math.max(0, Math.round((todayUtc - harvestUtc) / 86400000));
  if (diff === 0) return { label: t('products.harvestedToday'), aged: false };
  if (diff === 1) return { label: t('products.harvestedYesterday'), aged: false };
  return { label: `${diff} ${t('products.harvestedDaysAgo')}`, aged: diff > 3 };
}
