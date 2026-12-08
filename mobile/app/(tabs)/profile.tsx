import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../../src/constants/theme';
import { BioEditor } from '../../src/components/BioEditor';

const LINKS = [
  { href: '/profile-edit', label: 'Skills, gear and availability', help: 'What producers see when they match crew' },
  { href: '/crewcalls', label: 'Crew calls', help: 'Browse open calls or post your own' },
  { href: '/applications', label: 'My applications', help: 'Where each application stands' },
  { href: '/teams', label: 'My teams', help: 'Crew lists and team chat' },
  { href: '/onboarding', label: 'Craft and home base', help: 'Change your craft, city or live location' },
];

export default function ProfileScreen() {
  const { user, logout, refreshUser } = useAuth();
  const router = useRouter();

  const doLogout = async () => {
    await logout();
    router.replace('/(auth)/login');
  };

  const handleLogout = () => {
    // Alert buttons do nothing on web, so skip the confirm there.
    if (Platform.OS === 'web') {
      doLogout();
      return;
    }
    Alert.alert('Log out', 'Log out of Konnect on this device?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: doLogout },
    ]);
  };

  if (!user) return null;

  const tierLabel = ['Free', 'Pro', 'Studio'][user.account_tier] || 'Free';
  const canPost = user.account_tier > 0 || user.total_raves >= 5;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.section}>
        <Text style={styles.name}>{user.full_name}</Text>
        <Text style={styles.meta}>
          {[user.primary_craft, user.home_city ? `${user.home_city}, ${user.home_state}` : null].filter(Boolean).join(' · ')}
        </Text>
        <Text style={styles.email}>{user.email}</Text>
      </View>

      <View style={[styles.section, styles.statsRow]}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{user.total_raves}</Text>
          <Text style={styles.statLabel}>Raves</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{tierLabel}</Text>
          <Text style={styles.statLabel}>Plan</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{canPost ? 'Yes' : `${Math.max(0, 5 - user.total_raves)} to go`}</Text>
          <Text style={styles.statLabel}>Can post jobs</Text>
        </View>
      </View>

      <View style={styles.section}>
        <BioEditor initialBio={user.bio || ''} onSaved={refreshUser} />
      </View>

      <View style={styles.links}>
        {LINKS.map((l) => (
          <TouchableOpacity key={l.href} style={styles.linkRow} onPress={() => router.push(l.href as any)} activeOpacity={0.6}>
            <Text style={styles.linkLabel}>{l.label}</Text>
            <Text style={styles.linkHelp}>{l.help}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutText}>Log out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingBottom: 40 },
  section: { padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.title, color: Colors.textPrimary },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: Colors.textSecondary, marginTop: 2 },
  email: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.xs },
  statsRow: { flexDirection: 'row', justifyContent: 'space-around' },
  statItem: { alignItems: 'center' },
  statValue: { fontFamily: Fonts.displayBold, fontSize: FontSize.xxl, color: Colors.brass },
  statLabel: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  links: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  linkRow: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  linkLabel: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: Colors.textPrimary },
  linkHelp: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  logoutBtn: { borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, padding: Spacing.lg, alignItems: 'center', margin: Spacing.lg },
  logoutText: { fontFamily: Fonts.uiMedium, color: Colors.error, fontSize: FontSize.md },
});
