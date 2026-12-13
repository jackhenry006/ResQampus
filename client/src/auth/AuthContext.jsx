import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setApiToken, setUnauthorizedHandler } from '../api';

const SESSION_KEY = 'str_staff_session_v1';
const AuthContext = createContext(null);

function readStoredSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !parsed?.user || !parsed?.expires_at) {
      return null;
    }
    const expiresMs = new Date(parsed.expires_at).getTime();
    if (Number.isNaN(expiresMs) || expiresMs <= Date.now()) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredSession(session) {
  try {
    if (!session) {
      sessionStorage.removeItem(SESSION_KEY);
    } else {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota / privacy mode errors; in-memory session still works
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => {
    const restored = readStoredSession();
    setApiToken(restored?.token || '');
    return restored;
  });

  const clearSession = useCallback(() => {
    setApiToken('');
    writeStoredSession(null);
    setSession(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  const login = useCallback(async (email, password) => {
    const result = await api.login(email, password);
    const nextSession = {
      token: result.token,
      expires_at: result.expires_at,
      user: result.user,
    };
    setApiToken(nextSession.token);
    writeStoredSession(nextSession);
    setSession(nextSession);
    return nextSession;
  }, []);

  const logout = useCallback(async () => {
    const activeToken = session?.token || '';
    clearSession();
    if (activeToken) {
      try {
        await api.logout(activeToken);
      } catch {
        // Session is already cleared locally
      }
    }
  }, [session, clearSession]);

  const hasRole = useCallback(
    (allowedRoles) => {
      if (!session?.user?.role) return false;
      if (!allowedRoles || allowedRoles.length === 0) return true;
      return allowedRoles.includes(session.user.role);
    },
    [session]
  );

  const value = useMemo(
    () => ({
      session,
      token: session?.token || '',
      user: session?.user || null,
      isAuthenticated: Boolean(session?.token && session?.user),
      login,
      logout,
      clearSession,
      hasRole,
    }),
    [session, login, logout, clearSession, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
