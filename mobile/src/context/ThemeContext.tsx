import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { darkColors, lightColors, ThemeColors } from '../constants/theme';
import { storageGet, storageSet } from '../lib/storage';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';

export type ThemePreference = 'system' | 'light' | 'dark';
const THEME_KEY = 'konnect_theme';

interface ThemeContextType {
  colors: ThemeColors;
  scheme: 'light' | 'dark';
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
}

function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function colorsFor(scheme: 'light' | 'dark'): ThemeColors {
  return scheme === 'light' ? lightColors : darkColors;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const { user } = useAuth();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    storageGet(THEME_KEY).then((v) => { if (isPreference(v)) setPreferenceState(v); }).catch(() => {});
  }, []);

  // On login the server value wins.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    api.getSettings()
      .then((s: { theme?: string }) => {
        if (cancelled || !isPreference(s.theme)) return;
        setPreferenceState(s.theme);
        storageSet(THEME_KEY, s.theme).catch(() => {});
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [userId]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    storageSet(THEME_KEY, next).catch(() => {});
    if (userId) api.updateSettings({ theme: next }).catch(() => {});
  }, [userId]);

  const scheme: 'light' | 'dark' = preference === 'system' ? (system === 'light' ? 'light' : 'dark') : preference;
  const value = useMemo(() => ({ colors: colorsFor(scheme), scheme, preference, setPreference }), [scheme, preference, setPreference]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (context === undefined) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
}
