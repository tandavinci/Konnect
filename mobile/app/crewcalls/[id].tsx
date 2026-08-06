import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, Alert, TextInput,
} from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';

export default function CrewCallDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [call, setCall] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [dayRate, setDayRate] = useState('');
  const [note, setNote] = useState('');
  const [showApplyForm, setShowApplyForm] = useState(false);

  useEffect(() => { loadCall(); }, [id]);

  async function loadCall() {
    try {
      const data = await api.getCrewCall(id!);
      setCall(data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }

  async function handleApply() {
    setApplying(true);
    try {
      await api.applyToCrewCall(id!, dayRate || undefined, note || undefined);
      setApplied(true);
      setShowApplyForm(false);
      Alert.alert('Applied!', 'Your application has been sent. The producer will review it.');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to apply');
    } finally { setApplying(false); }
  }

  if (loading) return <View style={styles.center}><Stack.Screen options={{ title: 'Crew Call' }} /><ActivityIndicator size="large" color={Colors.primary} /></View>;
  if (!call) return <View style={styles.center}><Text style={{ color: Colors.textSecondary }}>Not found</Text></View>;

  const isPoster = user?.id === call.poster_id;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: call.title, headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />

      <View style={styles.card}>
        {call.urgency === 'urgent' && <Text style={styles.urgentBadge}>URGENT</Text>}
        <Text style={styles.title}>{call.title}</Text>
        <Text style={styles.poster}>by {call.poster_name} ({call.poster_raves} Raves)</Text>

        <View style={styles.infoGrid}>
          <InfoRow label="Role" value={call.target_craft} />
          <InfoRow label="Dates" value={`${new Date(call.start_date).toLocaleDateString()} - ${new Date(call.end_date).toLocaleDateString()}`} />
          {call.location_city && <InfoRow label="Location" value={`${call.location_city}${call.location_state ? ', ' + call.location_state : ''}`} />}
          {call.day_rate && <InfoRow label="Day Rate" value={call.day_rate} />}
          {call.radius_km && <InfoRow label="Radius" value={`${call.radius_km} km`} />}
        </View>

        {call.description && <Text style={styles.description}>{call.description}</Text>}

        {call.required_skills && call.required_skills.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Required Skills</Text>
            <View style={styles.chips}>{call.required_skills.map((s: string, i: number) => <Text key={i} style={styles.chip}>{s}</Text>)}</View>
          </View>
        )}

        {call.required_equipment && call.required_equipment.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Required Equipment</Text>
            <View style={styles.chips}>{call.required_equipment.map((e: string, i: number) => <Text key={i} style={styles.chip}>{e}</Text>)}</View>
          </View>
        )}
      </View>

      {/* Apply Button */}
      {!isPoster && call.status === 'OPEN' && !applied && (
        <View style={styles.card}>
          {!showApplyForm ? (
            <TouchableOpacity style={styles.applyBtn} onPress={() => setShowApplyForm(true)}>
              <Text style={styles.applyBtnText}>Apply with One Tap</Text>
            </TouchableOpacity>
          ) : (
            <View>
              <Text style={styles.sectionTitle}>Your Application</Text>
              <TextInput style={styles.input} placeholder="Your day rate (optional)" placeholderTextColor={Colors.textSecondary} value={dayRate} onChangeText={setDayRate} />
              <TextInput style={[styles.input, { minHeight: 80 }]} placeholder="Short note (optional)" placeholderTextColor={Colors.textSecondary} value={note} onChangeText={setNote} multiline textAlignVertical="top" />
              <TouchableOpacity style={styles.applyBtn} onPress={handleApply} disabled={applying}>
                <Text style={styles.applyBtnText}>{applying ? 'Sending...' : 'Send Application'}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {applied && (
        <View style={[styles.card, { borderColor: Colors.success }]}>
          <Text style={{ color: Colors.success, fontWeight: '600', textAlign: 'center' }}>Application Sent</Text>
        </View>
      )}

      <Text style={styles.footer}>{call.application_count} applications received</Text>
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
  content: { padding: Spacing.lg, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  card: { backgroundColor: Colors.surface, borderRadius: BorderRadius.lg, padding: Spacing.lg, marginBottom: Spacing.lg, borderWidth: 1, borderColor: Colors.border },
  urgentBadge: { fontSize: 10, fontWeight: '700', color: Colors.error, backgroundColor: 'rgba(244,67,54,0.15)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, alignSelf: 'flex-start', marginBottom: 6, overflow: 'hidden' },
  title: { fontSize: FontSize.xl, fontWeight: '700', color: Colors.textPrimary },
  poster: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 4 },
  infoGrid: { marginTop: Spacing.lg, gap: Spacing.sm },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between' },
  infoLabel: { fontSize: FontSize.sm, color: Colors.textSecondary },
  infoValue: { fontSize: FontSize.sm, color: Colors.textPrimary, fontWeight: '500' },
  description: { fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 22, marginTop: Spacing.lg },
  section: { marginTop: Spacing.lg },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '600', color: Colors.textPrimary, marginBottom: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: { fontSize: FontSize.xs, color: Colors.primary, backgroundColor: 'rgba(108,99,255,0.12)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
  applyBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, padding: Spacing.lg, alignItems: 'center', marginTop: Spacing.sm },
  applyBtnText: { color: '#FFF', fontWeight: '700', fontSize: FontSize.lg },
  input: { backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.textPrimary, fontSize: FontSize.md, marginBottom: Spacing.md },
  footer: { fontSize: FontSize.xs, color: Colors.textSecondary, textAlign: 'center', marginTop: Spacing.sm },
});
