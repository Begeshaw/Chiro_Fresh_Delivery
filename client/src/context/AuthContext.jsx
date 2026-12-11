import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/apiClient.js';
import { isSupabaseClientConfigured, supabase } from '../services/supabaseClient.js';

const AuthContext = createContext(null);

/**
 * Manages Supabase Auth session and synced user profile from /api/auth/me.
 */
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(isSupabaseClientConfigured());
  const [authError, setAuthError] = useState(null);

  const loadProfile = useCallback(async (activeSession) => {
    if (!activeSession?.access_token) {
      setUser(null);
      setAuthError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setAuthError(null);
    try {
      const data = await apiRequest('/auth/me', {
        token: activeSession.access_token,
      });
      setUser(data.user);
    } catch (err) {
      setUser(null);
      setAuthError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return undefined;
    }

    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      setSession(data.session);
      loadProfile(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession);
      loadProfile(nextSession);
    });

    return () => {
      isMounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = async (email, password) => {
    if (!supabase) {
      throw new Error('Supabase is not configured in client/.env yet.');
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw new Error(error.message);
    }
    setSession(data.session);
    await loadProfile(data.session);
    return data;
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
    setAuthError(null);
  };

  const sendPasswordReset = async (email) => {
    if (!supabase) {
      throw new Error('Supabase is not configured in client/.env yet.');
    }
    const redirectTo = `${window.location.origin}/reset-password?mode=update`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      throw new Error(error.message);
    }
  };

  const updatePassword = async (password) => {
    if (!supabase) {
      throw new Error('Supabase is not configured in client/.env yet.');
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      throw new Error(error.message);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        accessToken: session?.access_token || null,
        user,
        loading,
        authError,
        isConfigured: isSupabaseClientConfigured(),
        signIn,
        signOut,
        refreshProfile: () => loadProfile(session),
        sendPasswordReset,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
