import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api, UserSettings } from '../lib/api';
import { setTokens, clearTokens, getAccessToken } from '../lib/storage';
import { connectSocket, disconnectSocket } from '../lib/socket';
import { registerPushTokenWithBackend, unregisterPushTokenFromBackend } from '../lib/notifications';

export interface User {
  id: string;
  email: string;
  full_name: string;
  account_tier: number;
  total_raves: number;
  primary_craft?: string;
  primary_department?: string;
  home_city?: string;
  home_state?: string;
  headshot_url?: string;
  bio?: string;
  verified?: boolean;
  settings?: UserSettings;
}

/** First login: neither picked nor skipped the interest picker yet. */
export function needsInterestPicker(user: User | null): boolean {
  const s = user?.settings;
  return !!s && !s.interests_completed_at && !s.interests_skipped_at;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) {
        setUser(null);
        setLoading(false);
        return;
      }
      const userData = await api.getMe();
      setUser(userData);

      // Connect socket once authenticated
      try {
        await connectSocket();
      } catch {
        // Socket connection is non-critical
      }
      registerPushTokenWithBackend();
    } catch (err: any) {
      setUser(null);
      // Only a rejected session ends it. A dead network or a 5xx must not log the user out.
      if (err?.status === 401) await clearTokens();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const result = await api.login(email, password);
    await setTokens(result.access_token, result.refresh_token);
    setUser(await api.getMe());
    try { await connectSocket(); } catch {}
    registerPushTokenWithBackend();
  };

  const register = async (email: string, password: string, fullName: string) => {
    const result = await api.register(email, password, fullName);
    await setTokens(result.access_token, result.refresh_token);
    setUser(await api.getMe());
    try { await connectSocket(); } catch {}
    registerPushTokenWithBackend();
  };

  const logout = async () => {
    await unregisterPushTokenFromBackend(); // needs the session, so before logout/clearTokens
    try { await api.logout(); } catch {}
    disconnectSocket();
    await clearTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
