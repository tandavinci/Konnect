import React from 'react';
import { View, Text, TouchableOpacity, Linking } from 'react-native';
import type { TeamMessage } from '../../lib/api';
import { Fonts, Spacing, FontSize } from '../../constants/theme';
import { makeStyles } from '../../constants/makeStyles';

export const CARD_TYPES = ['callsheet_card', 'gear_alert', 'wrap_card'];

/** A call-sheet, gear-alert or wrap row in a channel. Plain rule and spacing, no nested card. */
export function SetCard({ msg, crewCount, busy, onAck }: { msg: TeamMessage; crewCount: number; busy: boolean; onAck: (id: string) => void }) {
  const styles = useStyles();
  const c = msg.card || {};
  const pin = c.latitude != null && c.longitude != null ? `https://www.google.com/maps?q=${c.latitude},${c.longitude}` : null;
  if (msg.message_type === 'gear_alert') {
    return (
      <View style={styles.card} accessibilityLabel="Gear alert">
        <Text style={styles.label}>Gear needed</Text>
        <Text style={styles.main}>{c.text}</Text>
        <Text style={styles.meta}>Asked by {msg.sender_name}</Text>
      </View>
    );
  }
  if (msg.message_type === 'wrap_card') {
    return (
      <View style={styles.card} accessibilityLabel="Wrap">
        <Text style={styles.label}>Wrapped</Text>
        <Text style={styles.main}>{c.shoot_date}</Text>
        <Text style={styles.meta}>Shoot day closed by {msg.sender_name}</Text>
      </View>
    );
  }
  return (
    <View style={styles.card} accessibilityLabel="Call sheet">
      <Text style={styles.label}>Call sheet{msg.pinned_at ? ' (pinned)' : ''}</Text>
      <Text style={styles.main}>{c.call_time}  {c.place}</Text>
      {pin ? (
        <TouchableOpacity onPress={() => Linking.openURL(pin)} accessibilityRole="link" style={styles.link}>
          <Text style={styles.linkText}>Open map pin</Text>
        </TouchableOpacity>
      ) : null}
      <Text style={styles.meta}>{msg.ack_count || 0} of {crewCount} confirmed</Text>
      <TouchableOpacity
        style={[styles.ack, msg.acked_by_me && styles.ackDone]}
        disabled={!!msg.acked_by_me || busy}
        onPress={() => onAck(msg.id)}
        accessibilityRole="button"
        accessibilityLabel={msg.acked_by_me ? 'Confirmed' : 'Got it'}
      >
        <Text style={[styles.ackText, msg.acked_by_me && styles.ackTextDone]}>{msg.acked_by_me ? 'Confirmed' : busy ? 'Saving' : 'Got it'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { borderLeftWidth: 3, borderLeftColor: c.primary, paddingLeft: Spacing.md, marginVertical: Spacing.md },
  label: { fontFamily: Fonts.uiMedium, fontSize: FontSize.xs, color: c.text, textTransform: 'uppercase' },
  main: { fontFamily: Fonts.uiMedium, fontSize: FontSize.lg, color: c.text, marginTop: 2 },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  link: { paddingVertical: Spacing.sm },
  linkText: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.text, textDecorationLine: 'underline' },
  ack: { marginTop: Spacing.sm, minHeight: 48, justifyContent: 'center', alignItems: 'center', backgroundColor: c.primary },
  ackDone: { backgroundColor: c.surface2 },
  ackText: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: c.onPrimary },
  ackTextDone: { color: c.textMuted },
}));
