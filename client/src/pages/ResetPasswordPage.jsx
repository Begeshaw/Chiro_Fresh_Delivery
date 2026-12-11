import { useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function ResetPasswordPage() {
  const { t } = useTranslation();
  const { sendPasswordReset, updatePassword } = useAuth();
  const [searchParams] = useSearchParams();
  const isUpdateMode = searchParams.get('mode') === 'update';

  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [doneMessage, setDoneMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setDoneMessage('');
    setSubmitting(true);
    try {
      if (isUpdateMode) {
        await updatePassword(newPassword);
        setDoneMessage(t('auth.resetUpdatedSuccess'));
      } else {
        await sendPasswordReset(email.trim());
        setDoneMessage(t('auth.resetSentSuccess'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-green-100 bg-white p-5 shadow-xs sm:p-8">
      <h1 className="text-2xl font-bold text-slate-900">
        {isUpdateMode ? t('auth.resetNewTitle') : t('auth.resetTitle')}
      </h1>
      <p className="mt-1 text-sm text-slate-600">{t('auth.resetSubtitle')}</p>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {doneMessage && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
          <span>{doneMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {isUpdateMode ? (
          <div>
            <label htmlFor="reset-pass" className="block text-sm font-semibold text-slate-800">
              {t('auth.newPassword')}
            </label>
            <input
              id="reset-pass"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
            />
          </div>
        ) : (
          <div>
            <label htmlFor="reset-email" className="block text-sm font-semibold text-slate-800">
              {t('auth.email')}
            </label>
            <input
              id="reset-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-5 py-3 text-base font-semibold text-white hover:bg-green-800 disabled:opacity-60"
        >
          <KeyRound className="h-5 w-5" aria-hidden="true" />
          <span>
            {submitting
              ? t('auth.submitting')
              : isUpdateMode
              ? t('auth.resetUpdateBtn')
              : t('auth.resetSendBtn')}
          </span>
        </button>
      </form>

      <p className="mt-5 text-center text-sm">
        <Link to="/login" className="font-semibold text-green-700 hover:underline">
          {t('nav.login')}
        </Link>
      </p>
    </div>
  );
}
