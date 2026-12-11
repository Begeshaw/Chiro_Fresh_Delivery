import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Save, UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ErrorState, LoadingState } from '../components/StatusStates.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function ProfilePage() {
  const { t, i18n } = useTranslation();
  const { user, accessToken, refreshProfile } = useAuth();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [kebeleId, setKebeleId] = useState(user?.kebele_id || '');
  const [farmName, setFarmName] = useState(user?.farm_name || '');
  const [farmLocation, setFarmLocation] = useState(user?.farm_location || '');
  const [vehicleType, setVehicleType] = useState(user?.vehicle_type || '');
  const [isAvailable, setIsAvailable] = useState(Boolean(user?.is_available));

  const [kebeles, setKebeles] = useState([]);
  const [kebeleStatus, setKebeleStatus] = useState('loading');
  const [kebeleError, setKebeleError] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || '');
      setPhone(user.phone || '');
      setKebeleId(user.kebele_id || '');
      setFarmName(user.farm_name || '');
      setFarmLocation(user.farm_location || '');
      setVehicleType(user.vehicle_type || '');
      setIsAvailable(Boolean(user.is_available));
    }
  }, [user]);

  const loadKebeles = useCallback(async () => {
    setKebeleStatus('loading');
    setKebeleError('');
    try {
      const res = await apiRequest('/kebeles');
      setKebeles(res.kebeles || []);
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

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    setSaved(false);

    try {
      const payload = {
        full_name: fullName.trim(),
        phone: phone.trim(),
        kebele_id: kebeleId || null,
      };
      if (user?.role === 'farmer') {
        payload.farm_name = farmName.trim() || null;
        payload.farm_location = farmLocation.trim() || null;
      }
      if (user?.role === 'delivery') {
        payload.vehicle_type = vehicleType.trim() || null;
        payload.is_available = isAvailable;
      }

      await apiRequest('/auth/me', {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify(payload),
      });
      await refreshProfile();
      setSaved(true);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-green-100 bg-white p-5 shadow-xs sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('profile.title')}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('profile.subtitle')}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800">
          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {user?.role} · {user?.approval_status}
          </span>
        </span>
      </div>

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

      {saveError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      )}

      {saved && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
          <span>{t('profile.savedSuccess')}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="mt-5 space-y-4">
        <div>
          <label htmlFor="prof-name" className="block text-sm font-semibold text-slate-800">
            {t('auth.fullName')}
          </label>
          <input
            id="prof-name"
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
            <label htmlFor="prof-phone" className="block text-sm font-semibold text-slate-800">
              {t('auth.phone')}
            </label>
            <input
              id="prof-phone"
              type="tel"
              required
              minLength={9}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
            />
          </div>

          <div>
            <label htmlFor="prof-kebele" className="block text-sm font-semibold text-slate-800">
              {t('auth.kebele')}
            </label>
            <select
              id="prof-kebele"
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

        {user?.role === 'farmer' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prof-farm" className="block text-sm font-semibold text-slate-800">
                {t('auth.farmName')}
              </label>
              <input
                id="prof-farm"
                type="text"
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
              />
            </div>

            <div>
              <label htmlFor="prof-farm-loc" className="block text-sm font-semibold text-slate-800">
                {t('auth.farmLocation')}
              </label>
              <input
                id="prof-farm-loc"
                type="text"
                value={farmLocation}
                onChange={(e) => setFarmLocation(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
              />
            </div>
          </div>
        )}

        {user?.role === 'delivery' && (
          <div className="space-y-3">
            <div>
              <label htmlFor="prof-vehicle" className="block text-sm font-semibold text-slate-800">
                {t('auth.vehicleType')}
              </label>
              <input
                id="prof-vehicle"
                type="text"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-200"
              />
            </div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-green-700 focus:ring-green-600"
              />
              <span>{t('profile.availableForDelivery')}</span>
            </label>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-5 py-3 text-base font-semibold text-white hover:bg-green-800 disabled:opacity-60"
        >
          <Save className="h-5 w-5" aria-hidden="true" />
          <span>{saving ? t('auth.submitting') : t('profile.saveChanges')}</span>
        </button>
      </form>
    </div>
  );
}
