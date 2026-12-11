import { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useNotifications } from '../context/NotificationContext.jsx';

export function NotificationBell() {
  const { t } = useTranslation();
  const { notifications, unreadCount, status, error, refresh, markAsRead, markAllRead } =
    useNotifications();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t('notifications.title')}
        onClick={() => setOpen((o) => !o)}
        className="relative inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-green-200 bg-white px-2.5 text-green-800 hover:bg-green-50"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-600 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-green-100 bg-white p-3 shadow-lg sm:w-80">
          <div className="flex items-center justify-between border-b border-green-100 pb-2">
            <h3 className="text-sm font-bold text-slate-900">{t('notifications.title')}</h3>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-xs font-semibold text-green-700 hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('notifications.markAllRead')}</span>
              </button>
            )}
          </div>

          <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
            {status === 'loading' && (
              <p className="py-4 text-center text-xs text-slate-500">{t('states.loading')}</p>
            )}
            {status === 'error' && (
              <div className="py-3 text-center">
                <p className="text-xs text-orange-700">{error}</p>
                <button
                  type="button"
                  onClick={refresh}
                  className="mt-2 rounded-lg bg-orange-600 px-3 py-1 text-xs font-semibold text-white"
                >
                  {t('states.retry')}
                </button>
              </div>
            )}
            {status !== 'loading' && status !== 'error' && notifications.length === 0 && (
              <p className="py-4 text-center text-xs text-slate-500">
                {t('notifications.empty')}
              </p>
            )}

            {notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => !n.is_read && markAsRead(n.id)}
                className={`cursor-pointer rounded-xl p-2.5 text-xs transition ${
                  n.is_read ? 'bg-slate-50 text-slate-600' : 'bg-green-50 text-slate-900'
                }`}
              >
                <p className="font-bold">{n.title}</p>
                <p className="mt-0.5 leading-snug">{n.body}</p>
                {n.related_order_id && (
                  <Link
                    to={`/orders/${n.related_order_id}`}
                    onClick={() => setOpen(false)}
                    className="mt-1 inline-block font-semibold text-green-700 hover:underline"
                  >
                    {t('notifications.viewOrder')}
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
