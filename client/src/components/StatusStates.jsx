import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * Reusable loading indicator used across pages and sections.
 */
export function LoadingState({ message }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center rounded-xl border border-green-100 bg-green-50/50 p-6 text-center"
    >
      <Loader2 className="h-7 w-7 animate-spin text-green-700" aria-hidden="true" />
      <p className="mt-2 text-sm font-medium text-slate-700">
        {message || t('states.loading')}
      </p>
    </div>
  );
}

/**
 * Reusable empty state when a list or view has no records.
 */
export function EmptyState({ title, message }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-6 text-center">
      <Inbox className="h-8 w-8 text-slate-400" aria-hidden="true" />
      <h3 className="mt-2 text-base font-semibold text-slate-800">
        {title || t('states.emptyTitle')}
      </h3>
      <p className="mt-1 text-sm text-slate-600">{message || t('states.emptyMessage')}</p>
    </div>
  );
}

/**
 * Reusable error state with an accessible retry button.
 */
export function ErrorState({ title, message, onRetry }) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-xl border border-orange-200 bg-orange-50 p-6 text-center"
    >
      <AlertCircle className="h-8 w-8 text-orange-600" aria-hidden="true" />
      <h3 className="mt-2 text-base font-semibold text-slate-900">
        {title || t('states.errorTitle')}
      </h3>
      <p className="mt-1 text-sm text-slate-700">{message || t('states.errorMessage')}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>{t('states.retry')}</span>
        </button>
      )}
    </div>
  );
}
