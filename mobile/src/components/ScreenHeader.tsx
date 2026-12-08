import React from 'react';
import { Stack } from 'expo-router';
import { Fonts } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
// One header config for pushed screens: dark bar, bone text, display-serif title.
export function ScreenHeader({ title, headerRight }: { title: string; headerRight?: () => React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Stack.Screen
      options={{
        headerShown: true,
        title,
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontFamily: Fonts.displayBold },
        headerShadowVisible: false,
        headerRight,
      }}
    />
  );
}
