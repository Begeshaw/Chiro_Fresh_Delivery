import {
  CheckCircle2,
  Leaf,
  ShoppingBag,
  Sprout,
  Truck,
  UserPlus,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useHealthCheck } from '../hooks/useHealthCheck.js';

/**
 * Landing page introducing Chiro Fresh Delivery and checking live API connectivity.
 */
export default function HomePage() {
  const { t } = useTranslation();
  const { status, data, error, retry } = useHealthCheck();

  const roleCards = [
    {
      icon: ShoppingBag,
      title: t('home.roles.customerTitle'),
      description: t('home.roles.customerDesc'),
    },
    {
      icon: Sprout,
      title: t('home.roles.farmerTitle'),
      description: t('home.roles.farmerDesc'),
    },
    {
      icon: Truck,
      title: t('home.roles.driverTitle'),
      description: t('home.roles.driverDesc'),
    },
  ];

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-green-100 bg-gradient-to-br from-green-50 via-white to-orange-50/40 p-5 sm:p-10">
        <div className="inline-flex items-center gap-2 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800">
          <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('home.badge')}</span>
        </div>

        <h1 className="mt-4 max-w-2xl text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          {t('home.heroTitle')}
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-700 sm:text-base">
          {t('home.heroSubtitle')}
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link
            to="/browse"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-green-700 px-5 py-3 text-base font-semibold text-white transition hover:bg-green-800"
          >
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            <span>{t('home.ctaBrowse')}</span>
          </Link>
          <Link
            to="/register"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-base font-semibold text-white transition hover:bg-orange-700"
          >
            <UserPlus className="h-5 w-5" aria-hidden="true" />
            <span>{t('home.ctaRegister')}</span>
          </Link>
        </div>
      </section>

      <section>
        <h2 className="text-lg font-bold text-slate-900 sm:text-xl">{t('home.rolesTitle')}</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {roleCards.map(({ icon: Icon, title, description }) => (
            <article
              key={title}
              className="rounded-xl border border-green-100 bg-white p-5 shadow-xs"
            >
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-green-100 text-green-800">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-base font-bold text-slate-900">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">{t('home.systemStatusTitle')}</h2>
        {status === 'loading' && <LoadingState />}
        {status === 'error' && (
          <ErrorState message={error || t('home.apiOffline')} onRetry={retry} />
        )}
        {status === 'success' && (
          <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-green-700" aria-hidden="true" />
            <div>
              <p className="font-semibold">{t('home.apiOnline')}</p>
              <p className="text-xs text-green-800">
                {data?.service} — {data?.city}
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
