import { Platform } from 'react-native';

declare const __DEV__: boolean;

// In dev mode:
// - Web browser: use localhost (same machine)
// - Physical phone (Expo Go): use your LAN IP so the phone can reach your PC
// - Android emulator: use 10.0.2.2 (special alias for host machine)
function getDevApiUrl(): string {
  if (Platform.OS === 'web') {
    return 'http://localhost:3000';
  }
  if (Platform.OS === 'android') {
    // Works for both emulator (10.0.2.2) and physical device (LAN IP)
    return 'http://10.92.97.44:3000';
  }
  // iOS simulator uses localhost, physical iOS device uses LAN IP
  return 'http://10.92.97.44:3000';
}

export const API_BASE_URL = __DEV__
  ? getDevApiUrl()
  : 'https://api.konnect.app';

export const WS_URL = API_BASE_URL;
