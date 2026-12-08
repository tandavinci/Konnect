'use client';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';

export type ThemePreference = 'system' | 'light' | 'dark';
export const THEME_STORAGE_KEY = 'konnect-theme';

interface ThemeContextType {
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

// 'system' removes the attribute so the prefers-color-scheme rule in globals.css decides.
function applyToDocument(pref: ThemePreference) {
  const root = document.documentElement;
  if (pref === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  // The no-flash script in layout.tsx already set the attribute; read the same value for state.
  useEffect(() => {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (isPreference(stored)) setPreferenceState(stored);
  }, []);

  // On login the server value wins.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    api
      .getSettings()
      .then((settings: { theme?: string }) => {
        if (cancelled || !isPreference(settings.theme)) return;
        localStorage.setItem(THEME_STORAGE_KEY, settings.theme);
        applyToDocument(settings.theme);
        setPreferenceState(settings.theme);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const setPreference = useCallback(
    (next: ThemePreference) => {
      localStorage.setItem(THEME_STORAGE_KEY, next);
      applyToDocument(next);
      setPreferenceState(next);
      if (userId) api.updateSettings({ theme: next }).catch(() => {});
    },
    [userId]
  );

  return <ThemeContext.Provider value={{ preference, setPreference }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
}
