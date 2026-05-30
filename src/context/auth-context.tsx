import React, { createContext, useContext, useEffect, useState } from 'react';
import { fetchWithAuth, getStoredToken, logoutUser, saveTokens } from '@/services/auth';

interface AuthContextValue {
  token: string | null;
  authReady: boolean;
  mustChangePassword: boolean;
  login: (access: string, refresh: string, remember?: boolean, mustChangePw?: boolean) => void;
  logout: () => Promise<void>;
  clearMustChangePassword: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(getStoredToken);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [authReady, setAuthReady] = useState<boolean>(() => !getStoredToken());

  useEffect(() => {
    if (!token) {
      setMustChangePassword(false);
      setAuthReady(true);
      return;
    }
    setAuthReady(false);
    fetchWithAuth('/api/v1/auth/usuarios/perfil/')
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (data?.must_change_password) setMustChangePassword(true); })
      .catch(() => {})
      .finally(() => setAuthReady(true));
  }, [token]);

  function login(access: string, refresh: string, remember = true, mustChangePw?: boolean) {
    saveTokens(access, refresh, remember);
    if (mustChangePw) setMustChangePassword(true);
    setAuthReady(false);
    setToken(access);
  }

  async function logout() {
    await logoutUser();
    setToken(null);
    setMustChangePassword(false);
  }

  function clearMustChangePassword() {
    setMustChangePassword(false);
  }

  return (
    <AuthContext.Provider value={{ token, authReady, mustChangePassword, login, logout, clearMustChangePassword }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
