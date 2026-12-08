import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors, Fonts, FontSize, Spacing, BorderRadius } from '../constants/theme';
export function EmptyState({ title, help, actionLabel, onAction }: { title: string; help?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      {help ? <Text style={styles.help}>{help}</Text> : null}
      {actionLabel && onAction ? (
        <TouchableOpacity style={styles.action} onPress={onAction} activeOpacity={0.7}>
          <Text style={styles.actionText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingVertical: 64 },
  title: { fontFamily: Fonts.display, fontSize: FontSize.xl, color: Colors.textPrimary, textAlign: 'center' },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: Colors.textSecondary, textAlign: 'center', marginTop: Spacing.sm, lineHeight: 20 },
  action: { marginTop: Spacing.lg, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  actionText: { fontFamily: Fonts.uiMedium, color: Colors.textPrimary, fontSize: FontSize.md },
});
