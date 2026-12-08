import React from 'react';
import { Stack } from 'expo-router';
import { Colors, Fonts } from '../constants/theme';
// One header config for pushed screens: dark bar, bone text, display-serif title.
export function ScreenHeader({ title, headerRight }: { title: string; headerRight?: () => React.ReactNode }) {
  return (
    <Stack.Screen
      options={{
        headerShown: true,
        title,
        headerStyle: { backgroundColor: Colors.background },
        headerTintColor: Colors.textPrimary,
        headerTitleStyle: { fontFamily: Fonts.displayBold },
        headerShadowVisible: false,
        headerRight,
      }}
    />
  );
}
