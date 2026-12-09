import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, FlatList, Linking, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { api, MakeCall, MakeFile } from '../../lib/api';
import { Fonts, Spacing, FontSize } from '../../constants/theme';
import { makeStyles } from '../../constants/makeStyles';
import { SkeletonRows } from '../Skeleton';
import { EmptyState } from '../EmptyState';
import { ErrorState, errorText } from '../ErrorState';
import { ListRow } from '../ListRow';
import { Button, Field } from '../form';

function useList<T>(fetcher: () => Promise<T[]>, tick: number) {
  const [data, setData] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setData(await fetcher()); setError(null); } catch (err) { setError(errorText(err)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  useEffect(() => { load(); }, [load]);
  return { data, error, reload: load };
}

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function FilesPanel({ teamId, tick }: { teamId: string; tick: number }) {
  const styles = useStyles();
  const { data, error, reload } = useList(() => api.makeFiles(teamId), tick);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function upload() {
    setActionError(null);
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.All, quality: 0.9 });
    if (picked.canceled || !picked.assets[0]) return;
    const a = picked.assets[0];
    const mime = a.mimeType || (a.type === 'video' ? 'video/mp4' : 'image/jpeg');
    setBusy(true);
    try {
      await api.makeUploadFile(teamId, { uri: a.uri, name: a.fileName || `upload-${Date.now()}.${mime.split('/')[1] || 'jpg'}`, mime, bytes: a.fileSize || 1 });
      await reload();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function open(f: MakeFile) {
    try {
      const { url } = await api.makeFileUrl(teamId, f.id);
      await Linking.openURL(url);
    } catch (err) {
      setActionError(errorText(err));
    }
  }

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <SkeletonRows count={3} />;
  return (
    <FlatList
      data={data}
      keyExtractor={(f) => f.id}
      ListHeaderComponent={
        <View style={styles.pad}>
          <Text style={styles.meta}>Photos and video from your library. PDFs and audio are shared from the web. Only people on this team can open files.</Text>
          <Button title="Share a photo or video" onPress={upload} busy={busy} />
          {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
        </View>
      }
      ListEmptyComponent={<EmptyState title="No files shared yet" help="Share a lookbook, a rough cut or a sound recording with the team." />}
      renderItem={({ item }) => (
        <ListRow onPress={() => open(item)}>
          <Text style={styles.title}>{item.name}</Text>
          <Text style={styles.meta}>{item.uploader_name || 'Someone'} · {size(Number(item.bytes))}</Text>
        </ListRow>
      )}
    />
  );
}

const PROVIDER: Record<MakeCall['provider'], string> = { google_meet: 'Google Meet', zoom: 'Zoom', external: 'Other link' };

export function CallsPanel({ teamId, userId, ownerId, tick }: { teamId: string; userId: string; ownerId: string; tick: number }) {
  const styles = useStyles();
  const { data, error, reload } = useList(() => api.makeCalls(teamId), tick);
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function create() {
    const start = new Date(when.replace(' ', 'T'));
    if (Number.isNaN(start.getTime())) { setFormError('Write the start as YYYY-MM-DD HH:MM, in your local time.'); return; }
    setBusy(true);
    try {
      await api.makeCreateCall(teamId, { title: title.trim(), starts_at: start.toISOString(), duration_min: Number(minutes) || 30, join_url: url.trim() });
      setTitle(''); setWhen(''); setUrl(''); setFormError(null);
      await reload();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function ics(c: MakeCall) {
    try {
      const { url: link } = await api.makeIcsLink(teamId, c.id);
      await Linking.openURL(link);
    } catch (err) {
      setFormError(errorText(err));
    }
  }
  async function cancel(c: MakeCall) {
    try { await api.makeCancelCall(teamId, c.id); await reload(); } catch (err) { setFormError(errorText(err)); }
  }

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <SkeletonRows count={3} />;
  return (
    <FlatList
      data={data}
      keyExtractor={(c) => c.id}
      ListHeaderComponent={
        <View style={styles.pad}>
          <Text style={styles.meta}>Konnect schedules calls. It does not host them: paste a Google Meet, Zoom or other https link.</Text>
          <Field label="Title" value={title} onChangeText={setTitle} placeholder="Grade review" />
          <Field label="Starts (your local time)" value={when} onChangeText={setWhen} placeholder="2026-09-01 18:30" autoCapitalize="none" />
          <Field label="Minutes" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />
          <Field label="Meeting link" value={url} onChangeText={setUrl} placeholder="https://meet.google.com/abc-defg-hij" autoCapitalize="none" keyboardType="url" error={formError} />
          <Button title="Schedule call" onPress={create} busy={busy} disabled={!title.trim() || !when.trim() || !url.trim()} />
        </View>
      }
      ListEmptyComponent={<EmptyState title="No calls scheduled" help="Create the meeting in Meet or Zoom, then paste its link above." />}
      renderItem={({ item }) => {
        const cancelled = item.status === 'cancelled';
        return (
          <ListRow>
            <Text style={[styles.title, cancelled && styles.struck]}>{item.title}</Text>
            <Text style={styles.meta}>
              {new Date(item.starts_at).toLocaleString()} · {item.duration_min} min · {cancelled ? 'Cancelled' : PROVIDER[item.provider]}
              {item.my_calendar_status === 'synced' ? ' · On your Google Calendar' : ''}
            </Text>
            {!cancelled ? (
              <View style={styles.actions}>
                <Button title="Open link" kind="plain" onPress={() => Linking.openURL(item.join_url)} />
                <Button title="Add to Google Calendar" kind="plain" onPress={() => WebBrowser.openBrowserAsync(item.google_add_url)} />
                <Button title="Download .ics" kind="plain" onPress={() => ics(item)} />
                {item.created_by === userId || ownerId === userId ? <Button title="Cancel call" kind="danger" onPress={() => cancel(item)} /> : null}
              </View>
            ) : null}
          </ListRow>
        );
      }}
    />
  );
}

void Platform;

const useStyles = makeStyles((c) => ({
  pad: { padding: Spacing.lg, gap: Spacing.sm },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: c.text },
  struck: { textDecorationLine: 'line-through', color: c.textMuted },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2, lineHeight: 18 },
  error: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.error },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
}));
