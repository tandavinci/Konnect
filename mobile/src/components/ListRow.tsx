import React from 'react';
import { View, TouchableOpacity, StyleSheet, ViewStyle } from 'react-native';
import { Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';
// Hairline-separated list row. Replaces per-item cards.
export function ListRow({ children, onPress, style }: { children: React.ReactNode; onPress?: () => void; style?: ViewStyle }) {
  const styles = useStyles();
  if (onPress) {
    return (
      <TouchableOpacity style={[styles.row, style]} onPress={onPress} activeOpacity={0.6}>
        {children}
      </TouchableOpacity>
    );
  }
  return <View style={[styles.row, style]}>{children}</View>;
}
const useStyles = makeStyles((c) => ({
  row: {
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
}));
