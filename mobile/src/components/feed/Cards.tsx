import React from 'react';
import { View, Text, TouchableOpacity, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { AdCardData, CallCardData, FeedReason, PersonCardData } from '../../lib/api';
import { track } from '../../lib/activity';
import { shortDate } from '../../lib/dates';
import { Fonts, FontSize, Spacing } from '../../constants/theme';
import { makeStyles } from '../../constants/makeStyles';

export function PersonCard({ reason, data, onHide }: { reason: FeedReason; data: PersonCardData; onHide: () => void }) {
  const styles = useStyles();
  const router = useRouter();
  const place = [data.home_city, data.home_state].filter(Boolean).join(', ');
  return (
    <View style={styles.item}>
      <Text style={styles.reason}>{reason.text}</Text>
      <TouchableOpacity onPress={() => router.push(`/user/${data.id}`)} accessibilityRole="link">
        <Text style={styles.name}>{data.full_name}{data.verified ? '  (Verified)' : ''}</Text>
      </TouchableOpacity>
      <Text style={styles.meta}>{[data.craft_name, place, `${data.total_raves} Raves`].filter(Boolean).join(' · ')}</Text>
      <View style={styles.actions}>
        <TouchableOpacity onPress={() => router.push(`/user/${data.id}`)}><Text style={styles.link}>View profile</Text></TouchableOpacity>
        <TouchableOpacity onPress={onHide}><Text style={styles.muted}>Not interested</Text></TouchableOpacity>
      </View>
    </View>
  );
}

const URGENCY: Record<CallCardData['urgency'], string> = { urgent: 'URGENT', normal: 'OPEN', planned: 'PLANNED' };

export function CrewCallCard({ reason, data, onHide }: { reason: FeedReason; data: CallCardData; onHide: () => void }) {
  const styles = useStyles();
  const router = useRouter();
  const place = [data.location_city, data.location_state].filter(Boolean).join(', ');
  return (
    <View style={styles.item}>
      <Text style={styles.reason}>{reason.text}</Text>
      <Text style={styles.tag}>{URGENCY[data.urgency]}</Text>
      <TouchableOpacity onPress={() => router.push(`/crewcalls/${data.id}`)} accessibilityRole="link">
        <Text style={styles.name}>{data.title}</Text>
      </TouchableOpacity>
      <Text style={styles.meta}>
        {[data.target_craft, place, `${shortDate(data.start_date)} to ${shortDate(data.end_date)}`, data.day_rate, `${data.application_count} applied`].filter(Boolean).join(' · ')}
      </Text>
      <Text style={styles.meta}>Posted by {data.poster_name}</Text>
      <View style={styles.actions}>
        <TouchableOpacity onPress={() => router.push(`/crewcalls/${data.id}`)}><Text style={styles.link}>See the call</Text></TouchableOpacity>
        <TouchableOpacity onPress={onHide}><Text style={styles.muted}>Not interested</Text></TouchableOpacity>
      </View>
    </View>
  );
}

/** House ad. Always labelled "Sponsored" in plain text; no accent colour and no hide action. */
export function SponsoredCard({ data }: { data: AdCardData }) {
  const styles = useStyles();
  return (
    <View style={styles.item} accessibilityLabel={`Sponsored: ${data.headline}`}>
      <Text style={styles.sponsored}>SPONSORED</Text>
      <Text style={styles.meta}>{data.advertiser_name}</Text>
      <Text style={styles.headline}>{data.headline}</Text>
      <Text style={styles.meta}>{data.body}</Text>
      <View style={styles.actions}>
        <TouchableOpacity
          accessibilityRole="link"
          onPress={() => { track('ad_click', 'ad', data.id); Linking.openURL(data.cta_url); }}
        >
          <Text style={styles.link}>{data.cta_label}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export const useStyles = makeStyles((c) => ({
  item: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: c.border },
  reason: { fontFamily: Fonts.ui, fontSize: 12, color: c.textMuted, marginBottom: 4 },
  tag: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.amberText, marginBottom: 2 },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.xl, color: c.text },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: Spacing.lg, marginTop: Spacing.md },
  link: { fontFamily: Fonts.uiBold, fontSize: FontSize.sm, color: c.link },
  muted: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted },
  sponsored: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.textMuted, marginBottom: 2 },
  headline: { fontFamily: Fonts.uiBold, fontSize: FontSize.md, color: c.text, marginTop: 4 },
}));
