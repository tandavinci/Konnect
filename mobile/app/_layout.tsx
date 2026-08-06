import { useEffect } from 'react';
import { Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '../src/context/AuthContext';
import { setupNotificationChannel } from '../src/lib/notifications';

export default function RootLayout() {
  useEffect(() => {
    setupNotificationChannel();
  }, []);

  return (
    <AuthProvider>
      <StatusBar style="light" />
      <Slot />
    </AuthProvider>
  );
}
