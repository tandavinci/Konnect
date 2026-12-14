import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Image, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { api, ApiError, MediaItem } from '../lib/api';
import { Button, SectionTitle } from './form';
import { SkeletonRows } from './Skeleton';
import { ErrorState, errorText } from './ErrorState';
import { ProfileMedia } from './ProfileMedia';
import { Fonts, FontSize, Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

const MAX_VIDEO_MB = 40;
const MAX_STILL_MB = 5;
const MAX_SECONDS = 60;

/** Send the picked file to the presigned form. Native uses a background upload task with progress. */
async function sendToStorage(
  ticket: { url: string; fields: Record<string, string> },
  uri: string,
  mime: string,
  onProgress: (fraction: number) => void
): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const form = new FormData();
    Object.entries(ticket.fields).forEach(([k, v]) => form.append(k, v));
    form.append('file', blob);
    const res = await fetch(ticket.url, { method: 'POST', body: form });
    if (res.status >= 300) throw new ApiError(res.status, 'The upload was refused. Check the file is an MP4 under 40 MB.', 'UPLOAD_REFUSED');
    onProgress(1);
    return;
  }
  const task = FileSystem.createUploadTask(
    ticket.url,
    uri,
    { httpMethod: 'POST', uploadType: FileSystem.FileSystemUploadType.MULTIPART, fieldName: 'file', mimeType: mime, parameters: ticket.fields },
    (p) => { if (p.totalBytesExpectedToSend > 0) onProgress(p.totalBytesSent / p.totalBytesExpectedToSend); }
  );
  const result = await task.uploadAsync();
  if (!result || result.status >= 300) {
    throw new ApiError(result?.status ?? 0, 'The upload was refused. Check the file is an MP4 under 40 MB.', 'UPLOAD_REFUSED');
  }
  onProgress(1);
}

/** Profile > Photos and video. Slots 1-3 are photos, slot 4 is one video of up to 60 seconds. */
export function MediaSection() {
  const styles = useStyles();
  const [media, setMedia] = useState<MediaItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmSlot, setConfirmSlot] = useState<number | null>(null);

  const load = useCallback(() => {
    setLoadError(null);
    api.getMyMedia().then(setMedia).catch((err) => setLoadError(errorText(err)));
  }, []);
  useEffect(load, [load]);

  const bySlot = (slot: number) => media?.find((m) => m.slot === slot);
  const put = (item: MediaItem) => setMedia((m) => [...(m ?? []).filter((x) => x.slot !== item.slot), item]);

  async function pickStill(slot: number) {
    setError(null);
    setMessage(null);
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.9 });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    if (asset.fileSize && asset.fileSize > MAX_STILL_MB * 1024 * 1024) {
      setError(`That photo is ${(asset.fileSize / 1024 / 1024).toFixed(1)} MB. The limit is ${MAX_STILL_MB} MB.`);
      return;
    }
    setBusySlot(slot);
    try {
      put(await api.uploadStill(slot, asset.uri, asset.mimeType));
      setMessage(`Photo ${slot} saved.`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusySlot(null);
    }
  }

  async function pickVideo() {
    setError(null);
    setMessage(null);
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Videos,
      // Ask the phone to hand over H.264 so camera-roll HEVC files pass the server check.
      videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
      videoMaxDuration: MAX_SECONDS,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const seconds = asset.duration ? asset.duration / 1000 : null;
    if (seconds !== null && seconds > MAX_SECONDS + 0.5) {
      setError(`That video is ${Math.round(seconds)} seconds. The limit is ${MAX_SECONDS}.`);
      return;
    }
    let bytes = asset.fileSize ?? 0;
    if (!bytes && Platform.OS !== 'web') {
      const info = await FileSystem.getInfoAsync(asset.uri);
      bytes = info.exists && 'size' in info ? info.size : 0;
    }
    if (bytes > MAX_VIDEO_MB * 1024 * 1024) {
      setError(`That video is ${Math.ceil(bytes / 1024 / 1024)} MB. The limit is ${MAX_VIDEO_MB} MB.`);
      return;
    }
    const mime = asset.mimeType === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
    setBusySlot(4);
    setProgress(0);
    try {
      const ticket = await api.startVideoUpload(mime, bytes || 1);
      await sendToStorage(ticket.upload, asset.uri, mime, setProgress);
      put(await api.completeVideoUpload(ticket.key));
      setMessage('Video saved.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusySlot(null);
      setProgress(null);
    }
  }

  async function remove(slot: number) {
    setConfirmSlot(null);
    setError(null);
    setBusySlot(slot);
    try {
      await api.deleteMedia(slot);
      setMedia((m) => (m ?? []).filter((x) => x.slot !== slot));
      setMessage(slot === 4 ? 'Video removed.' : `Photo ${slot} removed.`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusySlot(null);
    }
  }

  return (
    <View style={styles.section}>
      <SectionTitle>PHOTOS AND VIDEO</SectionTitle>
      <Text style={styles.help}>
        Three photos and one video make a complete profile. Photos up to {MAX_STILL_MB} MB; location data is removed. Video: up to {MAX_SECONDS} seconds and {MAX_VIDEO_MB} MB, any shorter length is fine.
      </Text>
      {loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : media === null ? (
        <SkeletonRows count={2} />
      ) : (
        <>
          <Text style={styles.count}>{media.length} of 4 filled</Text>
          <ProfileMedia media={media} />
          {[1, 2, 3].map((slot) => (
            <View key={slot} style={styles.slotRow}>
              {bySlot(slot) ? <Image source={{ uri: bySlot(slot)!.thumb_url ?? bySlot(slot)!.url }} style={styles.thumb} accessibilityLabel={`Photo ${slot}`} /> : <View style={styles.thumbEmpty} />}
              <View style={{ flex: 1, gap: Spacing.xs }}>
                <Button title={busySlot === slot ? 'Uploading...' : bySlot(slot) ? `Replace photo ${slot}` : `Add photo ${slot}`} kind="plain" onPress={() => pickStill(slot)} disabled={busySlot !== null} />
                {bySlot(slot) ? <Button title={`Remove photo ${slot}`} kind="plain" onPress={() => setConfirmSlot(slot)} disabled={busySlot !== null} /> : null}
              </View>
            </View>
          ))}
          <View style={styles.slotRow}>
            <View style={{ flex: 1, gap: Spacing.xs }}>
              <Button title={busySlot === 4 ? 'Working...' : bySlot(4) ? 'Replace video' : 'Add video'} kind="plain" onPress={pickVideo} disabled={busySlot !== null} />
              {bySlot(4) ? <Button title="Remove video" kind="plain" onPress={() => setConfirmSlot(4)} disabled={busySlot !== null} /> : null}
            </View>
          </View>
          {progress !== null ? (
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
              <View style={styles.track}><View style={[styles.bar, { width: `${Math.round(progress * 100)}%` }]} /></View>
              <Text style={styles.help}>{progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : 'Checking the video...'}</Text>
            </View>
          ) : null}
          {confirmSlot !== null ? (
            <View style={styles.confirm}>
              <Text style={styles.confirmText}>{confirmSlot === 4 ? 'Remove your video?' : `Remove photo ${confirmSlot}?`} It disappears from your profile at once.</Text>
              <View style={{ flexDirection: 'row', gap: Spacing.md }}>
                <Button title="Cancel" kind="plain" onPress={() => setConfirmSlot(null)} />
                <Button title="Remove" kind="danger" onPress={() => remove(confirmSlot)} />
              </View>
            </View>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {message ? <Text style={styles.help}>{message}</Text> : null}
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  section: { marginBottom: Spacing.xl },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginVertical: Spacing.sm, lineHeight: 18 },
  count: { fontFamily: Fonts.uiBold, fontSize: FontSize.sm, color: c.text, marginBottom: Spacing.sm },
  slotRow: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center', paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border },
  thumb: { width: 56, height: 70, backgroundColor: c.surface2 },
  thumbEmpty: { width: 56, height: 70, borderWidth: 1, borderStyle: 'dashed', borderColor: c.borderStrong },
  track: { height: 6, backgroundColor: c.surface2, marginTop: Spacing.sm },
  bar: { height: 6, backgroundColor: c.navy },
  confirm: { paddingVertical: Spacing.md, gap: Spacing.sm },
  confirmText: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginVertical: Spacing.sm },
}));
