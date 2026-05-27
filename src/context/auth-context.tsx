import React, { createContext, useContext, useEffect, useState } from 'react';
import { fetchWithAuth, getStoredToken, logoutUser, saveTokens } from '@/services/auth';

interface AuthContextValue {
  token: string | null;
  mustChangePassword: boolean;
  login: (access: string, refresh: string, remember?: boolean) => void;
  logout: () => Promise<void>;
  clearMustChangePassword: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(getStoredToken);
  const [mustChangePassword, setMustChangePassword] = useState(false);

  useEffect(() => {
    if (!token) {
      setMustChangePassword(false);
      return;
    }
    fetchWithAuth('/api/v1/auth/users/me/')
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (data?.must_change_password) setMustChangePassword(true); })
      .catch(() => {});
  }, [token]);

  function login(access: string, refresh: string, remember = true) {
    saveTokens(access, refresh, remember);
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
    <AuthContext.Provider value={{ token, mustChangePassword, login, logout, clearMustChangePassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
