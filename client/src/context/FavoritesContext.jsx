import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

const FavoritesContext = createContext(null);

/**
 * Manages customer favorite products synced with /api/favorites.
 */
export function FavoritesProvider({ children }) {
  const { user, accessToken } = useAuth();
  const [favoriteIds, setFavoriteIds] = useState(new Set());
  const [favorites, setFavorites] = useState([]);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  const loadFavorites = useCallback(async () => {
    if (!user || user.role !== 'customer' || !accessToken) {
      setFavorites([]);
      setFavoriteIds(new Set());
      setStatus('idle');
      return;
    }
    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest('/favorites', { token: accessToken });
      const list = res.favorites || [];
      setFavorites(list);
      setFavoriteIds(new Set(list.map((f) => f.product_id)));
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken, user]);

  useEffect(() => {
    loadFavorites();
  }, [loadFavorites]);

  const toggleFavorite = async (productId) => {
    if (!accessToken || user?.role !== 'customer') return;
    const isFav = favoriteIds.has(productId);
    if (isFav) {
      await apiRequest(`/favorites/${productId}`, { method: 'DELETE', token: accessToken });
    } else {
      await apiRequest('/favorites', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ product_id: productId }),
      });
    }
    await loadFavorites();
  };

  return (
    <FavoritesContext.Provider
      value={{
        favorites,
        favoriteIds,
        status,
        error,
        refresh: loadFavorites,
        isFavorite: (id) => favoriteIds.has(id),
        toggleFavorite,
      }}
    >
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) {
    return {
      favorites: [],
      favoriteIds: new Set(),
      status: 'idle',
      error: '',
      refresh: async () => {},
      isFavorite: () => false,
      toggleFavorite: async () => {},
    };
  }
  return ctx;
}
