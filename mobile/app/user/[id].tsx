import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';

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
  const [hasRaved, setHasRaved] = useState(false);
  const [raving, setRaving] = useState(false);

  useEffect(() => {
    loadProfile();
    checkRave();
  }, [id]);

  async function loadProfile() {
    try {
      const data = await api.getProfile(id!);
      setProfile(data);
    } catch (err) {
      console.error('Profile load error:', err);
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

  async function handleRave() {
    setRaving(true);
    try {
      if (hasRaved) {
        await api.revokeRave(id!);
        setHasRaved(false);
        if (profile) setProfile({ ...profile, total_raves: profile.total_raves - 1 });
      } else {
        await api.giveRave(id!);
        setHasRaved(true);
        if (profile) setProfile({ ...profile, total_raves: profile.total_raves + 1 });
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Action failed');
    } finally {
      setRaving(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Profile', headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Profile' }} />
        <Text style={styles.emptyText}>User not found.</Text>
      </View>
    );
  }

  const isOwnProfile = user?.id === profile.id;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: profile.full_name, headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.textPrimary }} />

      <View style={styles.card}>
        <View style={styles.header}>
          <View style={styles.avatarLarge} />
          <View style={styles.headerInfo}>
            <Text style={styles.name}>{profile.full_name}</Text>
            <View style={styles.badges}>
              {profile.primary_craft && <Text style={styles.badge}>{profile.primary_craft}</Text>}
              {profile.secondary_craft && <Text style={styles.badge}>{profile.secondary_craft}</Text>}
              <Text style={[styles.badge, styles.raveBadge]}>{profile.total_raves} Raves</Text>
              {profile.home_city && <Text style={styles.badge}>{profile.home_city}, {profile.home_state}</Text>}
            </View>
          </View>
        </View>

        {!isOwnProfile && (
          <TouchableOpacity
            style={[styles.raveBtn, hasRaved && styles.raveBtnActive]}
            onPress={handleRave}
            disabled={raving}
          >
            <Text style={[styles.raveBtnText, hasRaved && styles.raveBtnTextActive]}>
              {raving ? '...' : hasRaved ? 'Remove Rave' : 'Give Rave'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {profile.bio && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>About</Text>
          <Text style={styles.bioText}>{profile.bio}</Text>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Info</Text>
        <Text style={styles.infoText}>Member since {new Date(profile.created_at).toLocaleDateString()}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  emptyText: { color: Colors.textSecondary },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  header: { flexDirection: 'row', alignItems: 'center' },
  avatarLarge: { width: 70, height: 70, borderRadius: 35, backgroundColor: Colors.surfaceLight, marginRight: Spacing.lg },
  headerInfo: { flex: 1 },
  name: { fontSize: FontSize.xl, fontWeight: '700', color: Colors.textPrimary },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.sm },
  badge: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    backgroundColor: Colors.surfaceLight,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  raveBadge: { backgroundColor: 'rgba(108,99,255,0.15)', color: Colors.primary },
  raveBtn: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    alignItems: 'center',
    marginTop: Spacing.lg,
  },
  raveBtnActive: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  raveBtnText: { color: '#FFF', fontWeight: '600', fontSize: FontSize.md },
  raveBtnTextActive: { color: Colors.textSecondary },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary, marginBottom: Spacing.sm },
  bioText: { color: Colors.textSecondary, lineHeight: 22 },
  infoText: { color: Colors.textSecondary, fontSize: FontSize.sm },
});
