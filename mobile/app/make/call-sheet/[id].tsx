import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api, CallSheet } from '../../../src/lib/api';
import { Fonts, Spacing, FontSize } from '../../../src/constants/theme';
import { makeStyles } from '../../../src/constants/makeStyles';
import { SkeletonRows } from '../../../src/components/Skeleton';
import { ErrorState, errorText } from '../../../src/components/ErrorState';
import { ScreenHeader } from '../../../src/components/ScreenHeader';

const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : 'Not set');

/** One published call sheet. Editing and printing happen on the web. */
export default function CallSheetScreen() {
  const styles = useStyles();
  const { id, teamId } = useLocalSearchParams<{ id: string; teamId: string }>();
  const [sheet, setSheet] = useState<CallSheet | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSheet(await api.makeSheet(teamId!, id!));
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, [teamId, id]);
  useEffect(() => { load(); }, [load]);

  const header = <ScreenHeader title="Call sheet" />;
  if (error) return <View style={styles.container}>{header}<ErrorState message={error} onRetry={load} /></View>;
  if (!sheet) return <View style={styles.container}>{header}<SkeletonRows count={5} /></View>;
  const row = (label: string, value: string | null | undefined) => (
    <View style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value || 'Not set'}</Text></View>
  );
  return (
    <View style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>{sheet.shoot_day.title}</Text>
        <Text style={styles.meta}>{sheet.shoot_day.shoot_date}{sheet.shoot_day.location_name ? ` · ${sheet.shoot_day.location_name}` : ''}</Text>
        <Text style={styles.meta}>{sheet.status === 'published' ? `Published, version ${sheet.version}` : 'Draft'}</Text>
        {row('General call', hhmm(sheet.general_call_time))}
        {row('Wrap', hhmm(sheet.shoot_day.wrap_time))}
        {row('Address', sheet.shoot_day.address)}
        {row('Weather', sheet.weather_note)}
        {row('Nearest hospital', [sheet.hospital_name, sheet.hospital_address].filter(Boolean).join(', '))}
        {row('Emergency contact', sheet.emergency_contact)}
        {sheet.scenes.length > 0 ? <Text style={styles.section}>SCENES</Text> : null}
        {sheet.scenes.map((s, i) => (
          <View key={i} style={styles.row}>
            <Text style={styles.label}>Scene {s.scene_no}</Text>
            <Text style={styles.value}>{[s.set, s.pages ? `${s.pages} pp` : null].filter(Boolean).join(' · ')}</Text>
          </View>
        ))}
        <Text style={styles.section}>CREW</Text>
        {sheet.entries.length === 0 ? <Text style={styles.meta}>No crew lines yet.</Text> : null}
        {sheet.entries.map((e, i) => (
          <View key={e.id || i} style={styles.row}>
            <Text style={styles.label}>{e.display_name}{e.role ? ` · ${e.role}` : ''}</Text>
            <Text style={styles.value}>{hhmm(e.call_time)}</Text>
          </View>
        ))}
        {sheet.notes ? (
          <View>
            <Text style={styles.section}>NOTES</Text>
            <Text style={styles.value}>{sheet.notes}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  body: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.title, color: c.text },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  section: { fontFamily: Fonts.uiBold, fontSize: 11, letterSpacing: 1.5, color: c.textMuted, marginTop: Spacing.xl, marginBottom: Spacing.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.lg, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border },
  label: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: c.text, flexShrink: 1 },
  value: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.textMuted, flexShrink: 1, textAlign: 'right' },
}));
