import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api, MediaItem, ProfileLink } from '../../src/lib/api';
import { ProfileLinks } from '../../src/components/ProfileLinks';
import { ProfileMedia } from '../../src/components/ProfileMedia';
import { ProfilePackages } from '../../src/components/ProfilePackages';
import { ProfileRaves } from '../../src/components/ProfileRaves';
import { useAuth } from '../../src/context/AuthContext';
import { Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { SkeletonRows } from '../../src/components/Skeleton';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';

interface Profile {
  id: string;
  full_name: string;
  total_raves: number;
  account_tier: number;
  verified: boolean;
  follower_count: number;
  following_count: number;
  links: ProfileLink[];
  media: MediaItem[];
  bio: string | null;
  primary_craft: string | null;
  secondary_craft: string | null;
  home_city: string | null;
  home_state: string | null;
  created_at: string;
}

export default function UserProfileScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasRaved, setHasRaved] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    loadProfile();
    checkRave();
    api.getFollowState(id!).then((s) => setFollowing(s.following)).catch(() => {});
  }, [id]);

  async function loadProfile() {
    try {
      const data = await api.getProfile(id!);
      setProfile(data);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  async function checkRave() {
    try {
      const result = await api.checkRave(id!);
      setHasRaved(result.hasRaved);
    } catch {}
  }

  // Optimistic: flip the button and count first, roll back if the request fails.
  async function handleRave() {
    if (!profile) return;
    const wasRaved = hasRaved;
    const delta = wasRaved ? -1 : 1;
    setActionError(null);
    setHasRaved(!wasRaved);
    setProfile({ ...profile, total_raves: profile.total_raves + delta });
    try {
      if (wasRaved) await api.revokeRave(id!);
      else await api.giveRave(id!);
    } catch (err: any) {
      setHasRaved(wasRaved);
      setProfile((p) => (p ? { ...p, total_raves: p.total_raves - delta } : p));
      setActionError(errorText(err));
    }
  }

  async function handleFollow() {
    if (!profile || followBusy) return;
    setFollowBusy(true);
    setActionError(null);
    try {
      const next = following ? await api.unfollow(id!) : await api.follow(id!);
      setFollowing(next.following);
      setProfile({ ...profile, follower_count: next.follower_count, following_count: next.following_count });
    } catch (err: any) {
      setActionError(errorText(err));
    } finally {
      setFollowBusy(false);
    }
  }

  const retry = () => { setLoading(true); loadProfile(); };

  if (loading) return <View style={styles.container}><ScreenHeader title="Profile" /><SkeletonRows count={3} /></View>;
  if (!profile) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Profile" />
        <ErrorState message={error || "This profile isn't available."} onRetry={retry} />
      </View>
    );
  }

  const isOwnProfile = user?.id === profile.id;
  const place = profile.home_city ? `${profile.home_city}, ${profile.home_state}` : null;
  const crafts = [profile.primary_craft, profile.secondary_craft].filter(Boolean).join(' · ');

  return (
    <ScrollView style={styles.container}>
      <ScreenHeader title={profile.full_name} />
      <View style={styles.section}>
        <Text style={styles.name}>{profile.full_name}{profile.verified ? '  (Verified)' : ''}</Text>
        {crafts ? <Text style={styles.meta}>{crafts}</Text> : null}
        {place ? <Text style={styles.meta}>{place}</Text> : null}
        <Text style={styles.raves}>{profile.total_raves} Raves</Text>
        <Text style={styles.meta}>{profile.follower_count} followers · {profile.following_count} following</Text>
        {!isOwnProfile && (user?.verified || following) && (
          <TouchableOpacity style={[styles.raveBtn, following && styles.raveBtnActive]} onPress={handleFollow} disabled={followBusy} activeOpacity={0.7}>
            <Text style={[styles.raveBtnText, following && styles.raveBtnTextActive]}>{following ? 'Following' : 'Follow'}</Text>
          </TouchableOpacity>
        )}
        {!isOwnProfile && !user?.verified && !following && (
          <TouchableOpacity onPress={() => router.push('/verify')} style={{ marginTop: Spacing.lg }}>
            <Text style={styles.meta}>Verify your identity to follow</Text>
          </TouchableOpacity>
        )}
        {!isOwnProfile && (
          <TouchableOpacity style={[styles.raveBtn, hasRaved && styles.raveBtnActive]} onPress={handleRave} activeOpacity={0.7}>
            <Text style={[styles.raveBtnText, hasRaved && styles.raveBtnTextActive]}>{hasRaved ? 'Raved' : 'Give a Rave'}</Text>
          </TouchableOpacity>
        )}
        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>ABOUT</Text>
        <Text style={profile.bio ? styles.bioText : styles.muted}>{profile.bio || 'No bio yet.'}</Text>
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>RAVES</Text>
        <ProfileRaves userId={profile.id} key={profile.total_raves} />
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>PHOTOS AND VIDEO</Text>
        <ProfileMedia media={profile.media ?? []} />
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>CREW PACKAGES</Text>
        <ProfilePackages userId={profile.id} canInvite={!isOwnProfile} />
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>LINKS</Text>
        <ProfileLinks links={profile.links ?? []} />
      </View>
      <View style={styles.section}>
        <Text style={styles.muted}>Member since {new Date(profile.created_at).toLocaleDateString()}</Text>
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  section: { padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.title, color: c.text },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.textMuted, marginTop: 2 },
  raves: { fontFamily: Fonts.displayBold, fontSize: FontSize.xxl, color: c.amberText, marginTop: Spacing.md },
  raveBtn: { backgroundColor: c.primary, borderRadius: BorderRadius.md, padding: Spacing.md, alignItems: 'center', marginTop: Spacing.lg },
  raveBtnActive: { backgroundColor: 'transparent', borderWidth: 1, borderColor: c.border },
  raveBtnText: { fontFamily: Fonts.uiBold, color: c.onPrimary, fontSize: FontSize.md },
  raveBtnTextActive: { color: c.textMuted },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginTop: Spacing.sm },
  sectionTitle: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.textMuted, marginBottom: Spacing.sm },
  bioText: { fontFamily: Fonts.ui, color: c.text, fontSize: FontSize.md, lineHeight: 22 },
  muted: { fontFamily: Fonts.ui, color: c.textMuted, fontSize: FontSize.sm },
}));
