import { useEffect } from 'react';
import { Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Fraunces_400Regular, Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_700Bold,
} from '@expo-google-fonts/instrument-sans';
import { AuthProvider } from '../src/context/AuthContext';
import { setupNotificationChannel } from '../src/lib/notifications';
import { Colors } from '../src/constants/theme';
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
  return (
    <AuthProvider>
      <StatusBar style="light" backgroundColor={Colors.background} />
      <Slot />
    </AuthProvider>
  );
}
