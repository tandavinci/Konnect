import { useEffect } from 'react';
import { View, Text } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { Fraunces_400Regular, Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_700Bold,
} from '@expo-google-fonts/instrument-sans';
import { AuthProvider } from '../src/context/AuthContext';
import { setupNotificationChannel, routeForNotification } from '../src/lib/notifications';
import { storageGet, storageSet } from '../src/lib/storage';
import { CONFIG_ERROR } from '../src/constants/config';
import { Colors, Fonts, FontSize, Spacing } from '../src/constants/theme';

const LAST_TAP_KEY = 'konnect_last_notification_tap';

// Opens the right screen when the user taps a push notification (app open, backgrounded or closed).
function NotificationTapRouter() {
  const router = useRouter();
  useEffect(() => {
    const open = (data: any) => {
      const href = routeForNotification(data);
      if (href) router.push(href as any);
    };
    Notifications.getLastNotificationResponseAsync?.().then((last) => {
      if (!last) return;
      // The OS keeps the last tap across launches; open it only once.
      const id = last.notification.request.identifier;
      storageGet(LAST_TAP_KEY).then((seen) => {
        if (seen === id) return;
        storageSet(LAST_TAP_KEY, id);
        open(last.notification.request.content.data);
      });
    }).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      storageSet(LAST_TAP_KEY, resp.notification.request.identifier);
      open(resp.notification.request.content.data);
    });
    return () => sub.remove();
  }, [router]);
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_400Regular,
    Fraunces_600SemiBold,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_700Bold,
  });

  useEffect(() => {
    setupNotificationChannel();
  }, []);

  // Keep the app usable on the system font if the fonts fail to load.
  if (!fontsLoaded && !fontError) return null;

  if (CONFIG_ERROR) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.background, justifyContent: 'center', padding: Spacing.xxl }}>
        <Text style={{ fontFamily: Fonts.display, fontSize: FontSize.xl, color: Colors.textPrimary }}>Konnect isn't set up yet</Text>
        <Text style={{ fontFamily: Fonts.ui, fontSize: FontSize.md, color: Colors.textSecondary, marginTop: Spacing.sm, lineHeight: 20 }}>{CONFIG_ERROR}</Text>
      </View>
    );
  }

  return (
    <AuthProvider>
      <StatusBar style="light" backgroundColor={Colors.background} />
      <NotificationTapRouter />
      {/* Pushed screens turn their header on through ScreenHeader; tabs and auth bring their own. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.background } }} />
    </AuthProvider>
  );
}
