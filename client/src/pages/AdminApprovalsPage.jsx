import { useCallback, useEffect, useState } from 'react';
import { CheckCircle, ShieldBan } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function AdminApprovalsPage() {
  const { t } = useTranslation();
  const { accessToken, user } = useAuth();

  const [filter, setFilter] = useState('pending');
  const [users, setUsers] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const loadUsers = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const qs = filter === 'all' ? '' : `?approval_status=${encodeURIComponent(filter)}`;
      const res = await apiRequest(`/admin/users${qs}`, { token: accessToken });
      setUsers(res.users || []);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken, filter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleStatusChange = async (targetId, nextStatus) => {
    setUpdatingId(targetId);
    try {
      await apiRequest(`/admin/users/${targetId}/status`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ approval_status: nextStatus }),
      });
      await loadUsers();
    } catch (err) {
      setError(err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const filters = [
    { key: 'pending', label: t('admin.filterPending') },
    { key: 'approved', label: t('admin.filterApproved') },
    { key: 'suspended', label: t('admin.filterSuspended') },
    { key: 'all', label: t('admin.filterAll') },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('admin.approvalsTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('admin.approvalsSubtitle')}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {filters.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={`min-h-10 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              filter === item.key
                ? 'bg-green-700 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-green-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState message={error} onRetry={loadUsers} />}
      {status === 'success' && users.length === 0 && (
        <EmptyState message={t('admin.noUsers')} />
      )}

      {status === 'success' && users.length > 0 && (
        <div className="space-y-3">
          {users.map((account) => (
            <article
              key={account.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-green-100 bg-white p-4 sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900">{account.full_name}</h2>
                  <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                    {account.role}
                  </span>
                  <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-900">
                    {account.approval_status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {account.phone}
                  {account.farm_name ? ` · ${account.farm_name}` : ''}
                  {account.vehicle_type ? ` · ${account.vehicle_type}` : ''}
                </p>
              </div>

              {account.id !== user?.id && (
                <div className="flex flex-wrap gap-2">
                  {account.approval_status !== 'approved' && (
                    <button
                      type="button"
                      disabled={updatingId === account.id}
                      onClick={() => handleStatusChange(account.id, 'approved')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-green-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
                    >
                      <CheckCircle className="h-4 w-4" aria-hidden="true" />
                      <span>{t('admin.approveBtn')}</span>
                    </button>
                  )}
                  {account.approval_status !== 'suspended' && (
                    <button
                      type="button"
                      disabled={updatingId === account.id}
                      onClick={() => handleStatusChange(account.id, 'suspended')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3.5 py-2 text-sm font-semibold text-orange-900 hover:bg-orange-100 disabled:opacity-60"
                    >
                      <ShieldBan className="h-4 w-4" aria-hidden="true" />
                      <span>{t('admin.suspendBtn')}</span>
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
