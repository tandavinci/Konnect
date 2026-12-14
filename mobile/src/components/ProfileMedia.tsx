import React from 'react';
import { View, Text, Image, Pressable } from 'react-native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useRouter } from 'expo-router';
import { MediaItem } from '../lib/api';
import { Fonts, FontSize, Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

/** Three photos in a fixed row, then the video. Tap to play; nothing autoplays. */
export function ProfileMedia({ media, own }: { media: MediaItem[]; own?: boolean }) {
  const styles = useStyles();
  const router = useRouter();
  const stills = media.filter((m) => m.kind === 'still').sort((a, b) => a.slot - b.slot);
  const video = media.find((m) => m.kind === 'video');
  if (media.length === 0) {
    return own ? (
      <Pressable onPress={() => router.push('/profile-edit')} accessibilityRole="link">
        <Text style={styles.muted}>No photos or video yet. Add up to three photos and a video of up to 60 seconds.</Text>
      </Pressable>
    ) : (
      <Text style={styles.muted}>No photos or video yet.</Text>
    );
  }
  return (
    <View style={{ gap: Spacing.md }}>
      {stills.length > 0 ? (
        <View style={styles.row}>
          {stills.map((s) => (
            <Image key={s.slot} source={{ uri: s.thumb_url ?? s.url }} style={styles.still} accessibilityLabel={`Photo ${s.slot}`} />
          ))}
        </View>
      ) : null}
      {video ? (
        <ProfileVideo url={video.url} posterUrl={video.poster_url} />

      ) : null}
      {own && media.length < 4 ? (
        <Pressable onPress={() => router.push('/profile-edit')} accessibilityRole="link">
          <Text style={styles.muted}>{media.length} of 4 filled. Add the rest</Text>
        </Pressable>
      ) : null}
    </View>
  );
}


/** The poster shows until playback starts; the video never autoplays. */
function ProfileVideo({ url, posterUrl }: { url: string; posterUrl?: string | null }) {
  const styles = useStyles();
  const player = useVideoPlayer(url);
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const [started, setStarted] = React.useState(false);
  React.useEffect(() => { if (isPlaying) setStarted(true); }, [isPlaying]);
  return (
    <View style={styles.video} accessibilityLabel="Profile video">
      <VideoView player={player} nativeControls contentFit="contain" style={{ width: '100%', height: '100%' }} />
      {posterUrl && !started ? (
        <Image source={{ uri: posterUrl }} style={styles.poster} resizeMode="contain" pointerEvents="none" />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', gap: Spacing.sm },
  still: { flex: 1, aspectRatio: 4 / 5, backgroundColor: c.surface2, borderWidth: 1, borderColor: c.border },
  video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: c.surface2, borderWidth: 1, borderColor: c.border },
  poster: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  muted: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, lineHeight: 18 },
}));
