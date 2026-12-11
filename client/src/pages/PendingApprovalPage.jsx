import { Clock, LogOut, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function PendingApprovalPage() {
  const { t } = useTranslation();
  const { user, refreshProfile, signOut } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.approval_status === 'approved') {
    return <Navigate to="/profile" replace />;
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-orange-200 bg-orange-50/70 p-6 text-center">
      <Clock className="mx-auto h-11 w-11 text-orange-600" aria-hidden="true" />
      <h1 className="mt-3 text-xl font-bold text-slate-900">{t('auth.pendingTitle')}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-700">{t('auth.pendingMessage')}</p>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={refreshProfile}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>{t('auth.refreshStatus')}</span>
        </button>
        <button
          type="button"
          onClick={signOut}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{t('nav.logout')}</span>
        </button>
      </div>
    </div>
  );
}
