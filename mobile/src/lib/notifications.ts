import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { EAS_PROJECT_ID } from '../constants/config';
import { api, PushPlatform } from './api';
import { storageGet, storageSet, storageRemove } from './storage';
import { darkColors } from '../constants/theme';

const PUSH_TOKEN_KEY = 'konnect_push_token';

// Configure how notifications appear when the app is in the foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

/**
 * Ask for permission and return the Expo push token.
 * Returns null on simulators, on web, when permission is denied, or when no EAS project id is set.
 */
export async function registerForPushNotifications(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  if (!Device.isDevice) {
    console.log('Push notifications need a physical device.');
    return null;
  }

  await setupNotificationChannel();

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    console.log('Push notification permission not granted.');
    return null;
  }

  if (!EAS_PROJECT_ID) {
    console.log('EXPO_PUBLIC_EAS_PROJECT_ID is not set, so Expo cannot issue a push token.');
    return null;
  }

  try {
    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
    return tokenData.data;
  } catch (err) {
    console.error('Failed to get push token:', err);
    return null;
  }
}

/**
 * Get a push token and send it to the backend. Safe to call on every login and app start:
 * the backend upserts per user and token. Never throws.
 */
export async function registerPushTokenWithBackend(): Promise<void> {
  try {
    const token = await registerForPushNotifications();
    if (!token) return;
    const platform: PushPlatform = Platform.OS === 'ios' ? 'ios' : 'android';
    await api.registerPushToken(token, platform);
    await storageSet(PUSH_TOKEN_KEY, token);
  } catch (err) {
    console.log('Push token registration failed:', (err as Error)?.message);
  }
}

/** Remove this device's token from the backend. Call before the session is cleared. Never throws. */
export async function unregisterPushTokenFromBackend(): Promise<void> {
  try {
    const token = await storageGet(PUSH_TOKEN_KEY);
    if (!token) return;
    await api.unregisterPushToken(token);
    await storageRemove(PUSH_TOKEN_KEY);
  } catch (err) {
    console.log('Push token removal failed:', (err as Error)?.message);
  }
}

/** Where a tapped notification should open, chosen by the notification's data.type. */
export function routeForNotification(data: any): string | null {
  const d = data || {};
  const crewCallId = d.crewCallId || d.crew_call_id;
  const teamId = d.teamId || d.team_id;
  switch (d.type) {
    case 'CREW_CALL_INVITE':
    case 'CREW_CALL_APPLICATION':
      return crewCallId ? `/crewcalls/${crewCallId}` : '/crewcalls';
    case 'CREW_CALL_ACCEPTED':
    case 'CREW_CALL_REJECTED':
      return '/applications';
    case 'TEAM_FORMED':
    case 'TEAM_MEMBER_ADDED':
      return teamId ? `/teams/${teamId}` : '/teams';
    case 'MAKE_TASK_ASSIGNED':
    case 'MAKE_SHOOT_DAY_CHANGED':
    case 'MAKE_CALL_SHEET_PUBLISHED':
    case 'MAKE_FILE_SHARED':
    case 'MAKE_CALL_SCHEDULED':
    case 'MAKE_MENTION':
      return teamId ? `/make/${teamId}` : '/(tabs)/make';
    case 'NEW_FOLLOWER':
      return d.follower_id ? `/user/${d.follower_id}` : '/notifications';
    case 'POST_COMMENT_RECEIVED':
      return '/(tabs)/feed';
    default:
      return d.type ? '/notifications' : null;
  }
}

/**
 * Set up the Android notification channel (required for Android 8+).
 */
export async function setupNotificationChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Konnect',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: darkColors.primary,
    });
    // Emergency dispatch: urgent calls starting within 24 hours.
    await Notifications.setNotificationChannelAsync('urgent', {
      name: 'Urgent crew calls',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 500, 250, 500],
      lightColor: darkColors.primary,
    });
  }
}

/**
 * Schedule a local notification (useful for in-app alerts).
 */
export async function showLocalNotification(title: string, body: string) {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: true },
    trigger: null, // Show immediately
  });
}
