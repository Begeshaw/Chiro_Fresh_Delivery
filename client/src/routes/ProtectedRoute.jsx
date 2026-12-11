import { ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Guards routes by authentication, approval status, and allowed user roles.
 */
export function ProtectedRoute({ children, allowedRoles, requireApproved = true }) {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-md py-8">
        <LoadingState />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (requireApproved && user.approval_status === 'pending') {
    return <Navigate to="/pending-approval" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-orange-200 bg-orange-50 p-6 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-orange-600" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">{t('auth.forbiddenTitle')}</h2>
        <p className="mt-1 text-sm text-slate-700">{t('auth.forbiddenMessage')}</p>
        <Link
          to="/"
          className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-green-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-800"
        >
          {t('nav.home')}
        </Link>
      </div>
    );
  }

  return children;
}
