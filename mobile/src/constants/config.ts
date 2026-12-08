// Both URLs come from the environment (mobile/.env, see mobile/.env.example).
// Expo inlines EXPO_PUBLIC_* values at bundle time, so restart Metro after editing .env.
const rawApi = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
const rawWs = (process.env.EXPO_PUBLIC_WS_URL || '').trim().replace(/\/+$/, '');

export const API_BASE_URL = rawApi;
export const WS_URL = rawWs || rawApi;
export const EAS_PROJECT_ID = (process.env.EXPO_PUBLIC_EAS_PROJECT_ID || '').trim();

// Shown by the root layout instead of the app when the API address is missing.
export const CONFIG_ERROR: string | null = rawApi
  ? null
  : 'EXPO_PUBLIC_API_URL is not set. Copy mobile/.env.example to mobile/.env (or run scripts/write-mobile-env.ps1), then restart Expo.';
