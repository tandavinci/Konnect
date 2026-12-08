import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

export function MessageBubble({ text, time, isOwn, senderName }: { text: string; time: string; isOwn: boolean; senderName?: string }) {
  const styles = useStyles();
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

const useStyles = makeStyles((c) => ({
  row: { marginBottom: Spacing.sm },
  rowOwn: { alignItems: 'flex-end' },
  rowOther: { alignItems: 'flex-start' },
  sender: { fontFamily: Fonts.uiMedium, fontSize: FontSize.xs, color: c.amberText, marginBottom: 2, marginLeft: 2 },
  bubble: { maxWidth: '75%', padding: Spacing.md, borderRadius: BorderRadius.lg },
  bubbleOwn: { backgroundColor: c.primary },
  bubbleOther: { backgroundColor: c.surface2 },
  text: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, lineHeight: 20 },
  textOwn: { color: c.onPrimary },
  time: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted, marginTop: Spacing.xs, alignSelf: 'flex-end' },
  timeOwn: { color: c.onPrimary, opacity: 0.7 },
}));
