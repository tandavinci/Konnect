import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';

export function MessageBubble({ text, time, isOwn, senderName }: { text: string; time: string; isOwn: boolean; senderName?: string }) {
  return (
    <View style={[styles.row, isOwn ? styles.rowOwn : styles.rowOther]}>
      {!isOwn && senderName ? <Text style={styles.sender}>{senderName}</Text> : null}
      <View style={[styles.bubble, isOwn ? styles.bubbleOwn : styles.bubbleOther]}>
        <Text style={[styles.text, isOwn && styles.textOwn]}>{text}</Text>
        <Text style={[styles.time, isOwn && styles.timeOwn]}>
          {new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginBottom: Spacing.sm },
  rowOwn: { alignItems: 'flex-end' },
  rowOther: { alignItems: 'flex-start' },
  sender: { fontFamily: Fonts.uiMedium, fontSize: FontSize.xs, color: Colors.brass, marginBottom: 2, marginLeft: 2 },
  bubble: { maxWidth: '75%', padding: Spacing.md, borderRadius: BorderRadius.lg },
  bubbleOwn: { backgroundColor: Colors.primary },
  bubbleOther: { backgroundColor: Colors.surfaceLight },
  text: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 20 },
  textOwn: { color: Colors.onPrimary },
  time: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: Spacing.xs, alignSelf: 'flex-end' },
  timeOwn: { color: Colors.onPrimary, opacity: 0.7 },
});
