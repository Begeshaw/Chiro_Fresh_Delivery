import { useState } from 'react';
import { AlertCircle, LogIn } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const { t } = useTranslation();
  const { signIn, isConfigured } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const destination = location.state?.from || '/profile';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-green-100 bg-white p-5 shadow-xs sm:p-8">
      <h1 className="text-2xl font-bold text-slate-900">{t('auth.loginTitle')}</h1>
      <p className="mt-1 text-sm text-slate-600">{t('auth.loginSubtitle')}</p>

      {!isConfigured && (
        <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs text-orange-900">
          {t('auth.supabaseMissingNotice')}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-sm font-semibold text-slate-800">
            {t('auth.email')}
          </label>
          <input
            id="login-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
          />
        </div>

        <div>
          <label htmlFor="login-password" className="block text-sm font-semibold text-slate-800">
            {t('auth.password')}
          </label>
          <input
            id="login-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
          />
        </div>

        <div className="flex justify-end">
          <Link to="/reset-password" className="text-sm font-medium text-green-700 hover:underline">
            {t('auth.forgotPassword')}
          </Link>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-5 py-3 text-base font-semibold text-white transition hover:bg-green-800 disabled:opacity-60"
        >
          <LogIn className="h-5 w-5" aria-hidden="true" />
          <span>{submitting ? t('auth.submitting') : t('auth.submitLogin')}</span>
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-slate-600">
        {t('auth.noAccount')}{' '}
        <Link to="/register" className="font-semibold text-orange-600 hover:underline">
          {t('nav.register')}
        </Link>
      </p>
    </div>
  );
}
