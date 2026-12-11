import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ShoppingBag, Sprout, Truck, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function RegisterPage() {
  const { t, i18n } = useTranslation();

  const [role, setRole] = useState('customer');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [kebeleId, setKebeleId] = useState('');
  const [farmName, setFarmName] = useState('');
  const [farmLocation, setFarmLocation] = useState('');
  const [vehicleType, setVehicleType] = useState('');

  const [kebeles, setKebeles] = useState([]);
  const [kebeleStatus, setKebeleStatus] = useState('loading');
  const [kebeleError, setKebeleError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successInfo, setSuccessInfo] = useState(null);

  const loadKebeles = useCallback(async () => {
    setKebeleStatus('loading');
    setKebeleError('');
    try {
      const data = await apiRequest('/kebeles');
      setKebeles(data.kebeles || []);
      setKebeleStatus('success');
    } catch (err) {
      setKebeleError(err.message);
      setKebeleStatus('error');
    }
  }, []);

  useEffect(() => {
    loadKebeles();
  }, [loadKebeles]);

  const getKebeleLabel = (k) => {
    if (i18n.language === 'om' && k.name_om) return k.name_om;
    if (i18n.language === 'am' && k.name_am) return k.name_am;
    return k.name;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitting(true);
    try {
      const payload = {
        email: email.trim(),
        password,
        full_name: fullName.trim(),
        phone: phone.trim(),
        role,
        kebele_id: kebeleId || null,
      };
      if (role === 'farmer') {
        payload.farm_name = farmName.trim();
        if (farmLocation.trim()) payload.farm_location = farmLocation.trim();
      }
      if (role === 'delivery') {
        payload.vehicle_type = vehicleType.trim();
      }

      const result = await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSuccessInfo(result);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const roleOptions = [
    { id: 'customer', label: t('auth.roleCustomer'), icon: ShoppingBag },
    { id: 'farmer', label: t('auth.roleFarmer'), icon: Sprout },
    { id: 'delivery', label: t('auth.roleDelivery'), icon: Truck },
  ];

  if (successInfo) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-green-200 bg-green-50 p-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-green-700" aria-hidden="true" />
        <h1 className="mt-3 text-xl font-bold text-slate-900">
          {successInfo.user?.approval_status === 'pending'
            ? t('auth.pendingTitle')
            : t('auth.registerTitle')}
        </h1>
        <p className="mt-2 text-sm text-slate-700">{successInfo.message}</p>
        <Link
          to="/login"
          className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-green-700 px-5 py-3 text-base font-semibold text-white hover:bg-green-800"
        >
          {t('nav.login')}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-green-100 bg-white p-5 shadow-xs sm:p-8">
      <h1 className="text-2xl font-bold text-slate-900">{t('auth.registerTitle')}</h1>
      <p className="mt-1 text-sm text-slate-600">{t('auth.registerSubtitle')}</p>

      {kebeleStatus === 'loading' && (
        <div className="mt-4">
          <LoadingState />
        </div>
      )}

      {kebeleStatus === 'error' && (
        <div className="mt-4">
          <ErrorState message={kebeleError} onRetry={loadKebeles} />
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <span className="block text-sm font-semibold text-slate-800">{t('auth.roleLabel')}</span>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {roleOptions.map(({ id, label, icon: Icon }) => {
              const selected = role === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRole(id)}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center text-xs font-semibold transition sm:text-sm ${
                    selected
                      ? 'border-green-700 bg-green-50 text-green-900 ring-2 ring-green-200'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          {role !== 'customer' && (
            <p className="mt-2 rounded-lg bg-orange-50 px-3 py-2 text-xs text-orange-900">
              {t('auth.farmerApprovalNote')}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="reg-name" className="block text-sm font-semibold text-slate-800">
            {t('auth.fullName')}
          </label>
          <input
            id="reg-name"
            type="text"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="reg-email" className="block text-sm font-semibold text-slate-800">
              {t('auth.email')}
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
            />
          </div>

          <div>
            <label htmlFor="reg-phone" className="block text-sm font-semibold text-slate-800">
              {t('auth.phone')}
            </label>
            <input
              id="reg-phone"
              type="tel"
              required
              minLength={9}
              placeholder="+2519..."
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="reg-password" className="block text-sm font-semibold text-slate-800">
              {t('auth.password')}
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
            />
          </div>

          <div>
            <label htmlFor="reg-kebele" className="block text-sm font-semibold text-slate-800">
              {t('auth.kebele')}
            </label>
            <select
              id="reg-kebele"
              value={kebeleId}
              onChange={(e) => setKebeleId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
            >
              <option value="">{t('auth.selectKebele')}</option>
              {kebeles.map((k) => (
                <option key={k.id} value={k.id}>
                  {getKebeleLabel(k)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {role === 'farmer' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reg-farm" className="block text-sm font-semibold text-slate-800">
                {t('auth.farmName')}
              </label>
              <input
                id="reg-farm"
                type="text"
                required
                minLength={2}
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
              />
            </div>

            <div>
              <label htmlFor="reg-farm-loc" className="block text-sm font-semibold text-slate-800">
                {t('auth.farmLocation')}
              </label>
              <input
                id="reg-farm-loc"
                type="text"
                value={farmLocation}
                onChange={(e) => setFarmLocation(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
              />
            </div>
          </div>
        )}

        {role === 'delivery' && (
          <div>
            <label htmlFor="reg-vehicle" className="block text-sm font-semibold text-slate-800">
              {t('auth.vehicleType')}
            </label>
            <input
              id="reg-vehicle"
              type="text"
              required
              minLength={2}
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-base font-semibold text-white transition hover:bg-orange-700 disabled:opacity-60"
        >
          <UserPlus className="h-5 w-5" aria-hidden="true" />
          <span>{submitting ? t('auth.submitting') : t('auth.submitRegister')}</span>
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-slate-600">
        {t('auth.haveAccount')}{' '}
        <Link to="/login" className="font-semibold text-green-700 hover:underline">
          {t('nav.login')}
        </Link>
      </p>
    </div>
  );
}
