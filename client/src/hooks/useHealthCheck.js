import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../services/apiClient.js';

/**
 * Fetches backend /api/health status with loading, error, and retry support.
 */
export function useHealthCheck() {
  const [status, setStatus] = useState('loading');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const checkHealth = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const result = await apiRequest('/health');
      setData(result);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return { status, data, error, retry: checkHealth };
}
