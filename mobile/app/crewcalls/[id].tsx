import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { SkeletonRows } from '../../src/components/Skeleton';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';

export default function CrewCallDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [call, setCall] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [dayRate, setDayRate] = useState('');
  const [note, setNote] = useState('');
  const [showApplyForm, setShowApplyForm] = useState(false);

  useEffect(() => { loadCall(); }, [id]);

  async function loadCall() {
    try {
      const data = await api.getCrewCall(id!);
      setCall(data);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  // Optimistic: show "Applied" immediately, roll back and reopen the form if it fails.
  async function handleApply() {
    setApplyError(null);
    setApplied(true);
    setShowApplyForm(false);
    setCall((c: any) => (c ? { ...c, application_count: (c.application_count || 0) + 1 } : c));
    try {
      await api.applyToCrewCall(id!, dayRate || undefined, note || undefined);
    } catch (err: any) {
      setApplied(false);
      setShowApplyForm(true);
      setCall((c: any) => (c ? { ...c, application_count: Math.max(0, (c.application_count || 1) - 1) } : c));
      setApplyError(errorText(err));
    }
  }

  const header = <ScreenHeader title="Crew call" />;
  if (loading) return <View style={styles.container}>{header}<SkeletonRows count={3} /></View>;
  if (!call) {
    return (
      <View style={styles.container}>
        {header}
        <ErrorState message={error || 'This crew call was closed or removed.'} onRetry={() => { setLoading(true); loadCall(); }} />
      </View>
    );
  }

  const isPoster = user?.id === call.poster_id;
  const dates = `${new Date(call.start_date).toLocaleDateString()} to ${new Date(call.end_date).toLocaleDateString()}`;
  const place = call.location_city ? `${call.location_city}${call.location_state ? ', ' + call.location_state : ''}` : null;

  return (
    <ScrollView style={styles.container}>
      <ScreenHeader title={call.title} />
      <View style={styles.section}>
        <Text style={styles.craft}>
          {(call.target_craft || '').toUpperCase()}
          {call.urgency === 'urgent' ? <Text style={styles.urgent}>  URGENT</Text> : null}
        </Text>
        <Text style={styles.title}>{call.title}</Text>
        <Text style={styles.poster}>{call.poster_name} · {call.poster_raves} Raves</Text>
        <View style={styles.infoGrid}>
          <InfoRow label="Dates" value={dates} />
          {place && <InfoRow label="Location" value={place} />}
          {call.day_rate && <InfoRow label="Day rate" value={call.day_rate} />}
          {call.radius_km && <InfoRow label="Radius" value={`${call.radius_km} km`} />}
        </View>
        {call.description && <Text style={styles.description}>{call.description}</Text>}
      </View>

      {call.required_skills && call.required_skills.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>SKILLS</Text>
          <Text style={styles.list}>{call.required_skills.join(' · ')}</Text>
        </View>
      )}
      {call.required_equipment && call.required_equipment.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>GEAR</Text>
          <Text style={styles.list}>{call.required_equipment.join(' · ')}</Text>
        </View>
      )}

      {!isPoster && call.status === 'OPEN' && !applied && (
        <View style={styles.applyPanel}>
          {!showApplyForm ? (
            <TouchableOpacity style={styles.applyBtn} onPress={() => setShowApplyForm(true)} activeOpacity={0.7}>
              <Text style={styles.applyBtnText}>Apply with one tap</Text>
            </TouchableOpacity>
          ) : (
            <View>
              <Text style={styles.sectionTitle}>YOUR APPLICATION</Text>
              <Text style={styles.fieldLabel}>Day rate</Text>
              <TextInput style={styles.input} placeholder="e.g. 18,000 INR (optional)" placeholderTextColor={Colors.textSecondary} value={dayRate} onChangeText={setDayRate} />
              <Text style={styles.fieldLabel}>Note</Text>
              <TextInput style={[styles.input, { minHeight: 80 }]} placeholder="Gear you bring, availability (optional)" placeholderTextColor={Colors.textSecondary} value={note} onChangeText={setNote} multiline textAlignVertical="top" />
              <TouchableOpacity style={styles.applyBtn} onPress={handleApply} activeOpacity={0.7}>
                <Text style={styles.applyBtnText}>Send application</Text>
              </TouchableOpacity>
            </View>
          )}
          {applyError ? <Text style={styles.error}>{applyError}</Text> : null}
        </View>
      )}
      {applied && (
        <View style={styles.applyPanel}>
          <Text style={styles.appliedText}>Applied. The producer has your profile and rate.</Text>
        </View>
      )}
      <Text style={styles.footer}>{call.application_count} applications so far</Text>
    </ScrollView>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  section: { padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  craft: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: Colors.primary, marginBottom: 2 },
  urgent: { color: Colors.error },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.xxl, color: Colors.textPrimary },
  poster: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.xs },
  infoGrid: { marginTop: Spacing.lg, gap: Spacing.sm },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between' },
  infoLabel: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: Colors.textSecondary },
  infoValue: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: Colors.textPrimary },
  description: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 22, marginTop: Spacing.lg },
  sectionTitle: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: Colors.textSecondary, marginBottom: Spacing.sm },
  list: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 22 },
  applyPanel: { margin: Spacing.lg, padding: Spacing.lg, backgroundColor: Colors.surface, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.border },
  applyBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, padding: Spacing.lg, alignItems: 'center' },
  applyBtnText: { fontFamily: Fonts.uiBold, color: Colors.onPrimary, fontSize: FontSize.lg },
  fieldLabel: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: Colors.textSecondary, marginBottom: Spacing.xs },
  input: { fontFamily: Fonts.ui, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.textPrimary, fontSize: FontSize.md, marginBottom: Spacing.md },
  error: { fontFamily: Fonts.ui, color: Colors.error, fontSize: FontSize.sm, marginTop: Spacing.sm },
  appliedText: { fontFamily: Fonts.uiMedium, color: Colors.success, textAlign: 'center' },
  footer: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: Colors.textSecondary, textAlign: 'center', marginBottom: Spacing.xxl },
});
