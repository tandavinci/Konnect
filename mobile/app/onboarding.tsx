import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { api } from '../src/lib/api';
import { useAuth } from '../src/context/AuthContext';
import { Fonts, Spacing, FontSize } from '../src/constants/theme';
import { makeStyles } from '../src/constants/makeStyles';
import { SkeletonRows } from '../src/components/Skeleton';
import { ErrorState, errorText } from '../src/components/ErrorState';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { CraftPicker, CraftsByDepartment, craftName } from '../src/components/CraftPicker';
import { Button, Field, Toggle } from '../src/components/form';

const STEPS = ['Your craft', 'Home base', 'Nearby calls'];

export default function OnboardingScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const [crafts, setCrafts] = useState<CraftsByDepartment | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [primary, setPrimary] = useState<number | null>(null);
  const [secondary, setSecondary] = useState<number | null>(null);
  const [city, setCity] = useState(user?.home_city || '');
  const [state, setState] = useState(user?.home_state || '');
  const [live, setLive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setCrafts((await api.getCrafts()).departments);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const header = <ScreenHeader title="Set up your profile" />;
  if (loading) return <View style={styles.container}>{header}<SkeletonRows count={4} /></View>;
  if (loadError || !crafts) return <View style={styles.container}>{header}<ErrorState message={loadError || undefined} onRetry={load} /></View>;

  const needsPlace = !city.trim() || !state.trim();

  async function finish() {
    setSaving(true);
    setSaveError(null);
    try {
      await api.updateMyProfile({
        ...(primary != null ? { primary_craft_id: primary } : {}),
        secondary_craft_id: secondary,
        home_city: city.trim(),
        home_state: state.trim(),
      });
      if (live) {
        // Live location is opt-in; if the phone says no, the profile still saves.
        try {
          const perm = await Location.requestForegroundPermissionsAsync();
          if (perm.status === 'granted') {
            const pos = await Location.getCurrentPositionAsync({});
            await api.updateLiveLocation(pos.coords.latitude, pos.coords.longitude);
          }
        } catch {}
      } else {
        try { await api.clearLiveLocation(); } catch {}
      }
      await refreshUser();
      router.replace('/(tabs)/feed');
    } catch (err) {
      setSaveError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.stepNo}>STEP {step + 1} OF {STEPS.length}</Text>
        <Text style={styles.title}>{STEPS[step]}</Text>

        {step === 0 && (
          <>
            <Text style={styles.help}>Producers match crew calls to your craft. Pick the one you get hired for most.</Text>
            <CraftPicker label="Primary craft" crafts={crafts} value={primary} onChange={setPrimary} />
            <CraftPicker label="Second craft (optional)" crafts={crafts} value={secondary} onChange={setSecondary} allowNone />
          </>
        )}

        {step === 1 && (
          <>
            <Text style={styles.help}>Your home base decides which crew calls reach you when you are not sharing live location.</Text>
            <Field label="City" value={city} onChangeText={setCity} placeholder="Mumbai" autoCapitalize="words" />
            <Field label="State" value={state} onChangeText={setState} placeholder="Maharashtra" autoCapitalize="words" />
          </>
        )}

        {step === 2 && (
          <>
            <Text style={styles.help}>Share live location to get crew calls near where you are today. You can turn it off any time in Edit profile.</Text>
            <Toggle
              label="Share live location"
              help={Platform.OS === 'web' ? 'The browser will ask for permission.' : 'Used only to match you with calls inside their radius.'}
              value={live}
              onChange={setLive}
            />
            <View style={styles.summary}>
              <Text style={styles.summaryLine}>{craftName(crafts, primary) || 'No craft chosen yet'}{secondary != null ? ` + ${craftName(crafts, secondary)}` : ''}</Text>
              <Text style={styles.summaryLine}>{city.trim() && state.trim() ? `${city.trim()}, ${state.trim()}` : 'No home base yet'}</Text>
            </View>
          </>
        )}

        {saveError ? <Text style={styles.error}>{saveError}</Text> : null}

        <View style={styles.actions}>
          {step > 0 && <View style={{ flex: 1, marginRight: Spacing.sm }}><Button title="Back" kind="plain" onPress={() => setStep(step - 1)} /></View>}
          <View style={{ flex: 1 }}>
            {step < STEPS.length - 1 ? (
              <Button
                title="Next"
                onPress={() => setStep(step + 1)}
                disabled={(step === 0 && primary == null) || (step === 1 && needsPlace)}
              />
            ) : (
              <Button title="Finish" onPress={finish} busy={saving} disabled={needsPlace} />
            )}
          </View>
        </View>
        <View style={{ marginTop: Spacing.md }}>
          <Button title="Skip for now" kind="plain" onPress={() => router.replace('/(tabs)/feed')} />
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  content: { padding: Spacing.lg, paddingBottom: 60 },
  stepNo: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.amberText },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.title, color: c.text, marginTop: Spacing.xs },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.textMuted, lineHeight: 20, marginVertical: Spacing.lg },
  summary: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, marginTop: Spacing.lg, paddingTop: Spacing.lg },
  summaryLine: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: c.text, marginBottom: Spacing.xs },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
  actions: { flexDirection: 'row', marginTop: Spacing.lg },
}));
