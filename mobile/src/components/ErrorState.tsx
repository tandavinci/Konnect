import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Fonts, FontSize, Spacing, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';
export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Couldn't load this</Text>
      <Text style={styles.help}>{message || 'Check your connection and try again.'}</Text>
      {onRetry ? (
        <TouchableOpacity style={styles.retry} onPress={onRetry} activeOpacity={0.7}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
// Turns a thrown error into a plain-English line. Server messages pass through unchanged.
export function errorText(err: any): string {
  const msg = err?.message;
  if (!msg || /network request failed|failed to fetch|networkerror|load failed/i.test(msg)) {
    return "Can't reach the server. Check your connection and try again.";
  }
  return msg;
}
const useStyles = makeStyles((c) => ({
  wrap: { alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingVertical: 64 },
  title: { fontFamily: Fonts.display, fontSize: FontSize.xl, color: c.text, textAlign: 'center' },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.textMuted, textAlign: 'center', marginTop: Spacing.sm, lineHeight: 20 },
  retry: { marginTop: Spacing.lg, backgroundColor: c.primary, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.sm },
  retryText: { fontFamily: Fonts.uiBold, color: c.onPrimary, fontSize: FontSize.md },
}));
