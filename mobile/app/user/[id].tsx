import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { SkeletonRows } from '../../src/components/Skeleton';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';

interface Profile {
  id: string;
  full_name: string;
  total_raves: number;
  account_tier: number;
  bio: string | null;
  primary_craft: string | null;
  secondary_craft: string | null;
  home_city: string | null;
  home_state: string | null;
  created_at: string;
}

export default function UserProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasRaved, setHasRaved] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    loadProfile();
    checkRave();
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
        <Text style={styles.name}>{profile.full_name}</Text>
        {crafts ? <Text style={styles.meta}>{crafts}</Text> : null}
        {place ? <Text style={styles.meta}>{place}</Text> : null}
        <Text style={styles.raves}>{profile.total_raves} Raves</Text>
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
        <Text style={styles.muted}>Member since {new Date(profile.created_at).toLocaleDateString()}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  section: { padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.title, color: Colors.textPrimary },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: Colors.textSecondary, marginTop: 2 },
  raves: { fontFamily: Fonts.displayBold, fontSize: FontSize.xxl, color: Colors.brass, marginTop: Spacing.md },
  raveBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, padding: Spacing.md, alignItems: 'center', marginTop: Spacing.lg },
  raveBtnActive: { backgroundColor: 'transparent', borderWidth: 1, borderColor: Colors.border },
  raveBtnText: { fontFamily: Fonts.uiBold, color: Colors.onPrimary, fontSize: FontSize.md },
  raveBtnTextActive: { color: Colors.textSecondary },
  error: { fontFamily: Fonts.ui, color: Colors.error, fontSize: FontSize.sm, marginTop: Spacing.sm },
  sectionTitle: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: Colors.textSecondary, marginBottom: Spacing.sm },
  bioText: { fontFamily: Fonts.ui, color: Colors.textPrimary, fontSize: FontSize.md, lineHeight: 22 },
  muted: { fontFamily: Fonts.ui, color: Colors.textSecondary, fontSize: FontSize.sm },
});
