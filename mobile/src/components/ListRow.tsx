import React from 'react';
import { View, TouchableOpacity, StyleSheet, ViewStyle } from 'react-native';
import { Colors, Spacing } from '../constants/theme';
// Hairline-separated list row. Replaces per-item cards.
export function ListRow({ children, onPress, style }: { children: React.ReactNode; onPress?: () => void; style?: ViewStyle }) {
  if (onPress) {
    return (
      <TouchableOpacity style={[styles.row, style]} onPress={onPress} activeOpacity={0.6}>
        {children}
      </TouchableOpacity>
    );
  }
  return <View style={[styles.row, style]}>{children}</View>;
}
const styles = StyleSheet.create({
  row: {
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
});
