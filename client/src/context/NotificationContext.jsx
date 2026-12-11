import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';
import { supabase } from '../services/supabaseClient.js';

const NotificationContext = createContext(null);

/**
 * Loads in-app notifications and subscribes to live updates via Supabase Realtime.
 */
export function NotificationProvider({ children }) {
  const { user, accessToken } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!user || !accessToken) {
      setNotifications([]);
      setUnreadCount(0);
      setStatus('idle');
      return;
    }

    setStatus('loading');
    setError('');
    try {
      const res = await apiRequest('/notifications', { token: accessToken });
      setNotifications(res.notifications || []);
      setUnreadCount(res.unreadCount || 0);
      setStatus('success');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, [accessToken, user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!supabase || !user?.id) return undefined;

    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const item = payload.new;
          setNotifications((prev) => [item, ...prev]);
          if (!item.is_read) {
            setUnreadCount((c) => c + 1);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  const markAsRead = async (id) => {
    if (!accessToken) return;
    await apiRequest(`/notifications/${id}/read`, {
      method: 'PATCH',
      token: accessToken,
    });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
  };

  const markAllRead = async () => {
    if (!accessToken) return;
    await apiRequest('/notifications/read-all', {
      method: 'PATCH',
      token: accessToken,
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        status,
        error,
        refresh,
        markAsRead,
        markAllRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return ctx;
}
