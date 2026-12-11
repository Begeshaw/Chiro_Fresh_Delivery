import { AlertTriangle, CheckCircle2, Circle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const HAPPY_STEPS = ['pending', 'confirmed', 'assigned', 'picked_up', 'delivered'];

/**
 * Visual order timeline for Customer, Farmer, Driver, and Admin views.
 */
export function OrderTimeline({ status }) {
  const { t } = useTranslation();
  const isTerminalFailure = ['rejected', 'cancelled', 'failed'].includes(status);
  const currentIdx = HAPPY_STEPS.indexOf(status);

  if (isTerminalFailure) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-orange-200 bg-orange-50 p-3.5 text-sm text-orange-900">
        <AlertTriangle className="h-5 w-5 shrink-0 text-orange-600" aria-hidden="true" />
        <div>
          <p className="font-bold">{t(`orders.statuses.${status}`)}</p>
          <p className="text-xs text-orange-800">{t('orders.timelineStoppedNote')}</p>
        </div>
      </div>
    );
  }

  return (
    <ol aria-label={t('orders.timelineLabel')} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {HAPPY_STEPS.map((step, index) => {
        const done = currentIdx >= index;
        return (
          <li
            key={step}
            className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs font-semibold ${
              done
                ? 'border-green-300 bg-green-50 text-green-900'
                : 'border-slate-200 bg-white text-slate-400'
            }`}
          >
            {done ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
            )}
            <span>{t(`orders.statuses.${step}`)}</span>
          </li>
        );
      })}
    </ol>
  );
}
