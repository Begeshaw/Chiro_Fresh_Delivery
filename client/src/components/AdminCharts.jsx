import { useTranslation } from 'react-i18next';

function BarListCard({ title, rows, valueSuffix = '', colorClass = 'bg-green-600' }) {
  const { t } = useTranslation();
  const maxVal = Math.max(1, ...rows.map((r) => r.value));

  return (
    <section className="rounded-2xl border border-green-100 bg-white p-4 shadow-xs">
      <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">{t('admin.noChartData')}</p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {rows.map((row) => {
            const widthPct = Math.max(6, Math.round((row.value / maxVal) * 100));
            return (
              <div key={row.label} className="space-y-1">
                <div className="flex justify-between text-xs font-medium text-slate-700">
                  <span className="truncate pr-2">{row.label}</span>
                  <span className="shrink-0 font-bold text-slate-900">
                    {row.displayValue ?? row.value}
                    {valueSuffix}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${colorClass}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/**
 * Smart Feature 8: Admin charts for orders by status, daily sales, top products, and kebele demand.
 */
export function AdminCharts({ reports }) {
  const { t } = useTranslation();
  if (!reports) return null;

  const statusRows = Object.entries(reports.statusCounts || {}).map(([statusKey, count]) => ({
    label: t(`orders.statuses.${statusKey}`, { defaultValue: statusKey }),
    value: Number(count),
  }));

  const salesRows = (reports.salesByDay || []).map((d) => ({
    label: d.date,
    value: Number(d.sales),
    displayValue: Number(d.sales).toFixed(2),
  }));

  const topProductRows = (reports.topProducts || []).map((p) => ({
    label: p.name,
    value: Number(p.revenue),
    displayValue: Number(p.revenue).toFixed(2),
  }));

  const kebeleRows = (reports.demandByKebele || []).map((k) => ({
    label: k.kebele,
    value: Number(k.count),
  }));

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <BarListCard
        title={t('admin.chartOrdersByStatus')}
        rows={statusRows}
        colorClass="bg-green-700"
      />
      <BarListCard
        title={t('admin.chartSalesTrend')}
        rows={salesRows}
        valueSuffix={` ${t('products.currency')}`}
        colorClass="bg-orange-600"
      />
      <BarListCard
        title={t('admin.chartTopProducts')}
        rows={topProductRows}
        valueSuffix={` ${t('products.currency')}`}
        colorClass="bg-green-600"
      />
      <BarListCard
        title={t('admin.chartKebeleDemand')}
        rows={kebeleRows}
        colorClass="bg-orange-500"
      />
    </div>
  );
}
