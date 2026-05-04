import React, { createContext, useContext, useState } from 'react';
import { clearTokens, getStoredToken, saveTokens } from '@/services/auth';

interface AuthContextValue {
  token: string | null;
  login: (access: string, refresh: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(getStoredToken);

  function login(access: string, refresh: string) {
    saveTokens(access, refresh);
    setToken(access);
  }

  function logout() {
    clearTokens();
    setToken(null);
  }

  return (
    <AuthContext.Provider value={{ token, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
