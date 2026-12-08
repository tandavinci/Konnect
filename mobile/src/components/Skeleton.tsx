import React, { useEffect, useRef } from 'react';
import { View, Animated, StyleSheet, ViewStyle } from 'react-native';
import { Spacing, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';
import { useTheme } from '../context/ThemeContext';
export function SkeletonBlock({ width = '100%', height = 14, style }: { width?: number | string; height?: number; style?: ViewStyle }) {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.75, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View
      style={[{ width: width as any, height, backgroundColor: colors.surface2, borderRadius: BorderRadius.sm, opacity }, style]}
    />
  );
}
export function SkeletonRows({ count = 5 }: { count?: number }) {
  const styles = useStyles();
  return (
    <View style={styles.wrap}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={styles.row}>
          <SkeletonBlock width="55%" height={16} />
          <SkeletonBlock width="85%" style={{ marginTop: Spacing.sm }} />
          <SkeletonBlock width="35%" style={{ marginTop: Spacing.sm }} />
        </View>
      ))}
    </View>
  );
}
const useStyles = makeStyles((c) => ({
  wrap: { flex: 1, backgroundColor: c.bg },
  row: { paddingVertical: Spacing.lg, paddingHorizontal: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
}));
