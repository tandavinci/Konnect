import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Fonts, FontSize, Spacing, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';
export function EmptyState({ title, help, actionLabel, onAction }: { title: string; help?: string; actionLabel?: string; onAction?: () => void }) {
  const styles = useStyles();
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
const useStyles = makeStyles((c) => ({
  wrap: { alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingVertical: 64 },
  title: { fontFamily: Fonts.display, fontSize: FontSize.xl, color: c.text, textAlign: 'center' },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.textMuted, textAlign: 'center', marginTop: Spacing.sm, lineHeight: 20 },
  action: { marginTop: Spacing.lg, borderWidth: 1, borderColor: c.border, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  actionText: { fontFamily: Fonts.uiMedium, color: c.text, fontSize: FontSize.md },
}));
