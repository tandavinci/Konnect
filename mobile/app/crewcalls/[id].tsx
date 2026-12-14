import { track } from '../../src/lib/activity';
import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput } from 'react-native';
import { Linking } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api, CrewCallApplication } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { useTheme } from '../../src/context/ThemeContext';
import { SkeletonRows } from '../../src/components/Skeleton';
import { EmptyState } from '../../src/components/EmptyState';
import { Button } from '../../src/components/form';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';

export default function CrewCallDetailScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [call, setCall] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [dayRate, setDayRate] = useState('');
  const [note, setNote] = useState('');
  const [showApplyForm, setShowApplyForm] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [briefBusy, setBriefBusy] = useState(false);

  const [apps, setApps] = useState<CrewCallApplication[] | null>(null);
  const [appsError, setAppsError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dispatchNote, setDispatchNote] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => { loadCall(); }, [id]);

  // The signed-in user may resolve after the call does, so key this on both.
  const posterId = call?.poster_id;
  useEffect(() => {
    if (user?.id && posterId && user.id === posterId) loadApps();
  }, [user?.id, posterId, id]);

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

  async function loadApps() {
    setAppsError(null);
    setApps(null);
    try {
      setApps(await api.getCrewCallApplications(id!));
    } catch (err) {
      setAppsError(errorText(err));
    }
  }

  async function respond(app: CrewCallApplication, accept: boolean) {
    setActionError(null);
    setBusyId(app.id);
    try {
      await api.respondToApplication(app.id, accept);
      await loadApps();
      loadCall();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusyId(null);
    }
  }

  async function formTeam() {
    setActionError(null);
    setBusyId('team');
    try {
      const team: any = await api.createTeamFromCrewCall(id!, call?.title);
      router.push(`/teams/${team.id}`);
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusyId(null);
    }
  }

  async function dispatchEmergency() {
    setActionError(null);
    setBusyId('dispatch');
    try {
      const r = await api.dispatchEmergency(id!);
      setDispatchNote(r.notified === 0 ? 'No one is Available Today within 25 km right now.' : `Alert sent to ${r.notified} crew within ${r.radius_km} km.`);
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusyId(null);
    }
  }

  async function cancelCall() {
    setActionError(null);
    setBusyId('cancel');
    try {
      await api.cancelCrewCall(id!);
      await loadCall();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusyId(null);
    }
  }

  async function openBrief() {
    setBriefBusy(true);
    try {
      const file = await api.crewCallBriefUrl(id!);
      await Linking.openURL(file.url);
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBriefBusy(false);
    }
  }
  // Optimistic: show "Applied" immediately, roll back and reopen the form if it fails.
  async function handleApply() {
    setApplyError(null);
    const questions: { id: string }[] = call?.screening_questions || [];
    if (questions.some((q) => !(answers[q.id] || '').trim())) {
      setApplyError('Answer every question before you send.');
      return;
    }
    setApplied(true);
    setShowApplyForm(false);
    setCall((c: any) => (c ? { ...c, application_count: (c.application_count || 0) + 1 } : c));
    try {
      await api.applyToCrewCall(id!, dayRate || undefined, note || undefined, questions.length ? questions.map((q) => ({ question_id: q.id, answer: answers[q.id].trim() })) : undefined);
      track('apply', 'crew_call', id!);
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
          {call.shift_hours ? <Text style={styles.badge}>  {call.shift_hours}H DAY</Text> : null}
          {call.project_type ? <Text style={styles.badge}>  {String(call.project_type).toUpperCase()}</Text> : null}
        </Text>
        <Text style={styles.title}>{call.title}</Text>
        <Text style={styles.poster}>{call.poster_name} · {call.poster_raves} Raves</Text>
        <View style={styles.infoGrid}>
          <InfoRow label="Dates" value={dates} />
          {place && <InfoRow label="Location" value={place} />}
          {call.day_rate && <InfoRow label="Day rate" value={call.day_rate} />}
          {call.shift_hours && <InfoRow label="Shift" value={`${call.shift_hours} hours`} />}
          {call.overtime_policy && <InfoRow label="Overtime" value={call.overtime_policy} />}
          {call.perks && call.perks.length > 0 && <InfoRow label="Perks" value={call.perks.map((p: string) => PERK_LABEL[p] || p).join(', ')} />}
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
          <Text style={styles.sectionTitle}>GEAR THE CREW BRINGS</Text>
          <Text style={styles.list}>{call.required_equipment.join(' · ')}</Text>
        </View>
      )}

      {call.production_gear && call.production_gear.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>PRODUCTION PROVIDES</Text>
          <Text style={styles.list}>{call.production_gear.join(' · ')}</Text>
        </View>
      )}
      {call.has_brief && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>BRIEF FILE</Text>
          {user ? (
            <Button title={call.brief_file_name ? `Open ${call.brief_file_name}` : 'Open brief file'} kind="plain" onPress={openBrief} busy={briefBusy} />
          ) : (
            <Text style={styles.list}>Log in to open the brief file.</Text>
          )}
        </View>
      )}
      {isPoster && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>APPLICANTS</Text>
          {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
        {dispatchNote ? <Text style={styles.appliedText}>{dispatchNote}</Text> : null}
          {appsError ? (
            <ErrorState message={appsError} onRetry={loadApps} />
          ) : apps === null ? (
            <SkeletonRows count={2} />
          ) : apps.length === 0 ? (
            <EmptyState
              title="No applications yet"
              help={call.status === 'OPEN' ? 'Crew in range are notified when a call is posted. A wider radius or a clearer title brings more.' : 'This call is closed.'}
              actionLabel={call.status === 'OPEN' ? 'Edit this call' : undefined}
              onAction={() => router.push(`/crewcalls/edit/${id}`)}
            />
          ) : (
            apps.map((a) => (
              <View key={a.id} style={styles.applicant}>
                <View style={styles.applicantTop}>
                  <Text style={styles.applicantName}>{a.full_name}</Text>
                  <Text style={[styles.status, a.status === 'accepted' && { color: colors.success }, a.status === 'rejected' && { color: colors.error }]}>{a.status.toUpperCase()}</Text>
                </View>
                <Text style={styles.applicantMeta}>
                  {[a.craft_name, a.home_city, `${a.total_raves ?? 0} Raves`, a.day_rate ? `${a.day_rate}/day` : null].filter(Boolean).join(' · ')}
                </Text>
                {a.note ? <Text style={styles.applicantNote}>{a.note}</Text> : null}
                {(a.answers || []).map((x) => (
                  <View key={x.question_id} style={{ marginTop: Spacing.sm }}>
                    <Text style={styles.applicantMeta}>{x.question}</Text>
                    <Text style={styles.applicantNote}>{x.answer}</Text>
                  </View>
                ))}
                {a.status === 'pending' && call.status === 'OPEN' && (
                  <View style={styles.applicantActions}>
                    <View style={{ flex: 1, marginRight: Spacing.sm }}><Button title="Accept" onPress={() => respond(a, true)} busy={busyId === a.id} /></View>
                    <View style={{ flex: 1 }}><Button title="Decline" kind="plain" onPress={() => respond(a, false)} disabled={busyId === a.id} /></View>
                  </View>
                )}
              </View>
            ))
          )}
          {apps && apps.some((a) => a.status === 'accepted') && call.status === 'OPEN' && (
            <View style={{ marginTop: Spacing.lg }}>
              <Button title="Form team from accepted crew" onPress={formTeam} busy={busyId === 'team'} />
            </View>
          )}
          {call.status === 'OPEN' && call.urgency === 'urgent' && String(call.start_date).slice(0, 10) <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) && (
            <View style={{ marginTop: Spacing.lg }}>
              <Button title="Emergency dispatch" onPress={dispatchEmergency} busy={busyId === 'dispatch'} />
            </View>
          )}
          {call.status === 'OPEN' && (
            <View style={styles.posterTools}>
              <View style={{ flex: 1, marginRight: Spacing.sm }}><Button title="Edit call" kind="plain" onPress={() => router.push(`/crewcalls/edit/${id}`)} /></View>
              <View style={{ flex: 1 }}><Button title="Cancel call" kind="danger" onPress={cancelCall} busy={busyId === 'cancel'} /></View>
            </View>
          )}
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
              <TextInput style={styles.input} placeholder="e.g. 18,000 INR (optional)" placeholderTextColor={colors.textMuted} value={dayRate} onChangeText={setDayRate} />
              <Text style={styles.fieldLabel}>Note</Text>
              <TextInput style={[styles.input, { minHeight: 80 }]} placeholder="Gear you bring, availability (optional)" placeholderTextColor={colors.textMuted} value={note} onChangeText={setNote} multiline textAlignVertical="top" />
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

const PERK_LABEL: Record<string, string> = { travel: 'Travel covered', food: 'Food on set', stay: 'Stay provided' };
function InfoRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  section: { padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  craft: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.link, marginBottom: 2 },
  urgent: { color: c.error },
  badge: { color: c.textMuted },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.xxl, color: c.text },
  poster: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: Spacing.xs },
  infoGrid: { marginTop: Spacing.lg, gap: Spacing.sm },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between' },
  infoLabel: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted },
  infoValue: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.text },
  description: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, lineHeight: 22, marginTop: Spacing.lg },
  sectionTitle: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.textMuted, marginBottom: Spacing.sm },
  list: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, lineHeight: 22 },
  applyPanel: { margin: Spacing.lg, padding: Spacing.lg, backgroundColor: c.surface, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: c.border },
  applyBtn: { backgroundColor: c.primary, borderRadius: BorderRadius.md, padding: Spacing.lg, alignItems: 'center' },
  applyBtnText: { fontFamily: Fonts.uiBold, color: c.onPrimary, fontSize: FontSize.lg },
  fieldLabel: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.textMuted, marginBottom: Spacing.xs },
  input: { fontFamily: Fonts.ui, backgroundColor: c.surface2, borderWidth: 1, borderColor: c.border, borderRadius: BorderRadius.md, padding: Spacing.md, color: c.text, fontSize: FontSize.md, marginBottom: Spacing.md },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginTop: Spacing.sm },
  appliedText: { fontFamily: Fonts.uiMedium, color: c.success, textAlign: 'center' },
  applicant: { paddingVertical: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  applicantTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  applicantName: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: c.text, flex: 1 },
  status: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.textMuted },
  applicantMeta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  applicantNote: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, marginTop: Spacing.sm, lineHeight: 20 },
  applicantActions: { flexDirection: 'row', marginTop: Spacing.md },
  posterTools: { flexDirection: 'row', marginTop: Spacing.xl },
  footer: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted, textAlign: 'center', marginBottom: Spacing.xxl },
}));
