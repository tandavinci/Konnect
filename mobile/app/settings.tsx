import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { api, CalendarStatus, UserSettings } from '../src/lib/api';
import { setTrackingConsent } from '../src/lib/activity';
import { Fonts, FontSize, Spacing } from '../src/constants/theme';
import { makeStyles } from '../src/constants/makeStyles';
import { SkeletonRows } from '../src/components/Skeleton';
import { ErrorState, errorText } from '../src/components/ErrorState';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Button, SectionTitle, Toggle } from '../src/components/form';

/** Settings > Activity: opt-in tracking (off by default), reset recommendations, delete activity data. */
export default function SettingsScreen() {
  const styles = useStyles();
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'reset' | 'delete' | null>(null);
  const [calendar, setCalendar] = useState<CalendarStatus | null>(null);
  const [calendarError, setCalendarError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const s = (await api.getSettings()) as UserSettings;
      setSettings(s);
      setTrackingConsent(s.tracking_consent);
    } catch (err) {
      setLoadError(errorText(err));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const loadCalendar = useCallback(async () => {
    setCalendarError(null);
    try { setCalendar(await api.calendarStatus()); } catch (err) { setCalendarError(errorText(err)); }
  }, []);
  useEffect(() => { loadCalendar(); }, [loadCalendar]);

  // Opens Google's consent page in the system browser. Device behaviour is NOT VERIFIED.
  async function connectCalendar() {
    setBusy(true);
    setCalendarError(null);
    try {
      const { url } = await api.calendarConnect();
      await WebBrowser.openAuthSessionAsync(url);
      await loadCalendar();
    } catch (err) {
      setCalendarError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function disconnectCalendar() {
    setBusy(true);
    setCalendarError(null);
    try { await api.calendarDisconnect(); await loadCalendar(); } catch (err) { setCalendarError(errorText(err)); } finally { setBusy(false); }
  }

  async function toggle(on: boolean) {
    setBusy(true);
    setActionError(null);
    setMessage(null);
    try {
      const next = (await api.updateSettings({ tracking_consent: on })) as UserSettings;
      setSettings(next);
      setTrackingConsent(next.tracking_consent);
      setMessage(on ? 'Activity tracking is on.' : 'Activity tracking is off.');
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function runConfirmed() {
    const which = confirm;
    setConfirm(null);
    if (!which) return;
    setBusy(true);
    setActionError(null);
    setMessage(null);
    try {
      if (which === 'reset') {
        await api.resetRecommendations();
        setMessage('Recommendations reset. Your picked interests stay.');
      } else {
        const r = await api.deleteActivityData();
        setMessage(r.events_deleted === 1 ? 'Deleted 1 recorded action.' : `Deleted ${r.events_deleted} recorded actions.`);
      }
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const header = <ScreenHeader title="Settings" />;
  if (loadError) return <View style={styles.container}>{header}<ErrorState message={loadError} onRetry={load} /></View>;
  if (!settings) return <View style={styles.container}>{header}<SkeletonRows count={3} /></View>;
  return (
    <View style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={styles.body}>
        <SectionTitle>ACTIVITY</SectionTitle>
        <Toggle
          label="Let Konnect learn from what I look at and react to."
          help="When this is on, Konnect counts which posts you see and how long you stay, and uses that to rank your feed. It is not shown to other members, and nobody can see who looked at their profile. With it off, only what you do on purpose (reacting, commenting, hiding, applying) is recorded."
          value={settings.tracking_consent}
          onChange={(v) => { if (!busy) toggle(v); }}
        />
        <View style={styles.row}>
          <Text style={styles.title}>Reset recommendations</Text>
          <Text style={styles.help}>Clears what the feed learned from your activity and the list of posts you have already seen. The interests you picked stay.</Text>
          <Button title="Reset recommendations" kind="plain" onPress={() => setConfirm('reset')} disabled={busy} />
        </View>
        <View style={styles.row}>
          <Text style={styles.title}>Delete my activity data</Text>
          <Text style={styles.help}>Deletes the actions Konnect has recorded for you and what the feed learned from them. Raw actions are also deleted automatically after 90 days.</Text>
          <Button title="Delete my activity data" kind="plain" onPress={() => setConfirm('delete')} disabled={busy} />
        </View>
        {confirm ? (
          <View style={styles.row}>
            <Text style={styles.title}>{confirm === 'reset' ? 'Reset recommendations?' : 'Delete your activity data?'}</Text>
            <Text style={styles.help}>This cannot be undone.</Text>
            <View style={{ flexDirection: 'row', gap: Spacing.md }}>
              <Button title="Cancel" kind="plain" onPress={() => setConfirm(null)} />
              <Button title={confirm === 'reset' ? 'Reset' : 'Delete'} kind="danger" onPress={runConfirmed} />
            </View>
          </View>
        ) : null}
        <SectionTitle>CALENDAR</SectionTitle>
        <View style={styles.row}>
          <Text style={styles.help}>Connect Google Calendar and team calls you are on are added to your own calendar. Konnect only writes events for calls, it does not read your other events and does not invite anyone by email. You can always download a .ics file instead.</Text>
          {calendarError ? (
            <View style={{ gap: Spacing.sm }}>
              <Text style={styles.error}>{calendarError}</Text>
              <Button title="Retry" kind="plain" onPress={loadCalendar} />
            </View>
          ) : !calendar ? (
            <SkeletonRows count={1} />
          ) : calendar.connected ? (
            <View style={{ gap: Spacing.sm }}>
              <Text style={styles.title}>Connected{calendar.google_email ? ` as ${calendar.google_email}` : ''}</Text>
              <Button title="Disconnect Google Calendar" kind="plain" onPress={disconnectCalendar} disabled={busy} />
            </View>
          ) : calendar.configured ? (
            <Button title="Connect Google Calendar" onPress={connectCalendar} busy={busy} />
          ) : (
            <Text style={styles.help}>Google Calendar is not set up on this server yet. Calls still have an Add to Google Calendar link and a .ics download.</Text>
          )}
        </View>        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
        {message ? <Text style={styles.help}>{message}</Text> : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  body: { padding: Spacing.lg },
  row: { paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: c.border, gap: Spacing.sm },
  title: { fontFamily: Fonts.uiBold, fontSize: FontSize.md, color: c.text },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, lineHeight: 18 },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginTop: Spacing.md },
}));
