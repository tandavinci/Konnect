import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { api, Skill, Equipment, Availability } from '../src/lib/api';
import { Fonts, Spacing, FontSize } from '../src/constants/theme';
import { makeStyles } from '../src/constants/makeStyles';
import { SkeletonRows } from '../src/components/Skeleton';
import { EmptyState } from '../src/components/EmptyState';
import { ErrorState, errorText } from '../src/components/ErrorState';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Button, Chip, Field, Label, SectionTitle, Segmented } from '../src/components/form';
import { InterestsSection } from '../src/components/InterestsSection';
import { LinksSection } from '../src/components/LinksSection';
import { MediaSection } from '../src/components/MediaSection';
import { PackagesSection } from '../src/components/PackagesSection';
import { addDays, isoDate, isValidIsoDate, shortDate } from '../src/lib/dates';

const SKILL_CATEGORIES = [
  { value: 'technical', label: 'Technical' },
  { value: 'software', label: 'Software' },
  { value: 'specialty', label: 'Specialty' },
  { value: 'general', label: 'General' },
] as const;
const GEAR_CATEGORIES: NonNullable<Equipment['category']>[] = ['camera', 'lens', 'lighting', 'grip', 'audio', 'drone', 'other'];
const AVAIL_STATUS = [
  { value: 'available', label: 'Available' },
  { value: 'tentative', label: 'Tentative' },
  { value: 'busy', label: 'Busy' },
] as const;

export default function ProfileEditScreen() {
  const styles = useStyles();
  const router = useRouter();
  const [skills, setSkills] = useState<Skill[]>([]);
  const [gear, setGear] = useState<Equipment[]>([]);
  const [avail, setAvail] = useState<Availability[]>([]);
  const [availableToday, setAvailableToday] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [skillName, setSkillName] = useState('');
  const [skillCat, setSkillCat] = useState<Skill['category']>('technical');
  const [gearName, setGearName] = useState('');
  const [gearBrand, setGearBrand] = useState('');
  const [gearCat, setGearCat] = useState<NonNullable<Equipment['category']>>('camera');
  const [from, setFrom] = useState(isoDate(new Date()));
  const [to, setTo] = useState(isoDate(addDays(new Date(), 6)));
  const [status, setStatus] = useState<Availability['status']>('available');
  const [rate, setRate] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, g, a, t] = await Promise.all([api.getSkills(), api.getEquipment(), api.getAvailability(), api.getAvailableToday()]);
      setAvailableToday(t.available_today);
      setSkills(s || []);
      setGear(g || []);
      setAvail(a || []);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Run a write, then reload the lists. Failures show above the sections and keep the form as typed.
  async function run(fn: () => Promise<unknown>, after?: () => void) {
    setActionError(null);
    try {
      await fn();
      after?.();
      await load();
    } catch (err) {
      setActionError(errorText(err));
    }
  }

  const header = <ScreenHeader title="Edit profile" />;
  if (loading) return <View style={styles.container}>{header}<SkeletonRows count={4} /></View>;
  if (error) return <View style={styles.container}>{header}<ErrorState message={error} onRetry={() => { setLoading(true); load(); }} /></View>;

  const datesOk = isValidIsoDate(from) && isValidIsoDate(to) && from <= to;

  return (
    <View style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}

        <View style={styles.section}>
          <SectionTitle>CRAFT, HOME BASE AND LOCATION</SectionTitle>
          <Button title="Change craft and home base" kind="plain" onPress={() => router.push('/onboarding')} />
          <Text style={styles.help}>Live location lets nearby crew calls find you. Stopping removes your live coordinates; your home base stays.</Text>
          <Button title="Stop sharing live location" kind="plain" onPress={() => run(() => api.clearLiveLocation())} />
        </View>


        <MediaSection />
        <InterestsSection />
        <LinksSection />
        <PackagesSection />
        <View style={styles.section}>
          <SectionTitle>SKILLS</SectionTitle>
          {skills.length === 0 ? (
            <Text style={styles.emptyLine}>No skills yet. Crew calls list required skills, so add the ones you can back up on set.</Text>
          ) : (
            <View style={styles.chipWrap}>
              {skills.map((s) => (
                <Chip key={s.id} label={s.skill_name} selected onRemove={() => run(() => api.removeSkill(s.id))} />
              ))}
            </View>
          )}
          <Field label="Add a skill" value={skillName} onChangeText={setSkillName} placeholder="Steadicam, DaVinci Resolve, Boom ops" maxLength={100} />
          <Segmented options={SKILL_CATEGORIES as any} value={skillCat} onChange={setSkillCat} />
          <View style={{ marginTop: Spacing.md }}>
            <Button
              title="Add skill"
              disabled={!skillName.trim()}
              onPress={() => run(() => api.addSkill(skillName.trim(), skillCat), () => setSkillName(''))}
            />
          </View>
        </View>

        <View style={styles.section}>
          <SectionTitle>GEAR</SectionTitle>
          {gear.length === 0 ? (
            <Text style={styles.emptyLine}>No gear listed. If you own a camera package, lights or a recorder, add it so producers can see it.</Text>
          ) : (
            gear.map((g) => (
              <View key={g.id} style={styles.gearRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.gearName}>{g.equipment_name}</Text>
                  <Text style={styles.gearMeta}>{[g.brand, g.category].filter(Boolean).join(' · ')}</Text>
                </View>
                <TouchableOpacity onPress={() => run(() => api.removeEquipment(g.id))} accessibilityLabel={`Remove ${g.equipment_name}`}>
                  <Text style={styles.remove}>Remove</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
          <View style={{ height: Spacing.md }} />
          <Field label="Gear name" value={gearName} onChangeText={setGearName} placeholder="Sony FX6" maxLength={150} />
          <Field label="Brand (optional)" value={gearBrand} onChangeText={setGearBrand} placeholder="Sony" maxLength={100} />
          <Label>Type</Label>
          <View style={styles.chipWrap}>
            {GEAR_CATEGORIES.map((c) => <Chip key={c} label={c} selected={gearCat === c} onPress={() => setGearCat(c)} />)}
          </View>
          <Button
            title="Add gear"
            disabled={!gearName.trim()}
            onPress={() => run(
              () => api.addEquipment({ equipment_name: gearName.trim(), brand: gearBrand.trim() || undefined, category: gearCat, owns: true }),
              () => { setGearName(''); setGearBrand(''); },
            )}
          />
        </View>

        <View style={styles.section}>
          <SectionTitle>AVAILABILITY AND DAY RATE</SectionTitle>
          <Text style={styles.help}>Crew calls only reach you if you are marked available for their dates.</Text>
          <Text style={styles.help}>Available Today lets urgent calls within 25 km of your live location alert you.</Text>
          <Button
            title={availableToday ? 'Available today. Switch off' : 'Switch on Available Today'}
            kind={availableToday ? 'plain' : 'primary'}
            onPress={async () => {
              setActionError(null);
              try {
                const next = await api.setAvailableToday(!availableToday);
                await load();
                if (availableToday && next.available_today) setActionError('Another window below still covers today. Remove it to switch off.');
              } catch (err) {
                setActionError(errorText(err));
              }
            }}
          />
          {avail.length === 0 ? (
            <EmptyState
              title="No dates marked"
              help="Without an available window you will not match any crew call."
              actionLabel="Mark the next 7 days available"
              onAction={() => run(() => api.setAvailability({ available_from: isoDate(new Date()), available_to: isoDate(addDays(new Date(), 6)), status: 'available' }))}
            />
          ) : (
            avail.map((a) => (
              <View key={a.id} style={styles.gearRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.gearName}>{shortDate(a.available_from)} to {shortDate(a.available_to)}</Text>
                  <Text style={styles.gearMeta}>{[a.status, a.day_rate ? `${a.day_rate}/day` : null].filter(Boolean).join(' · ')}</Text>
                </View>
                <TouchableOpacity onPress={() => run(() => api.removeAvailability(a.id))} accessibilityLabel="Remove this window">
                  <Text style={styles.remove}>Remove</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
          <View style={{ height: Spacing.md }} />
          <Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} placeholder="2025-01-20" autoCapitalize="none" maxLength={10} />
          <Field
            label="To (YYYY-MM-DD)"
            value={to}
            onChangeText={setTo}
            placeholder="2025-01-26"
            autoCapitalize="none"
            maxLength={10}
            error={!datesOk && from && to ? 'Use real dates, with the end on or after the start.' : null}
          />
          <Segmented options={AVAIL_STATUS as any} value={status} onChange={setStatus} />
          <View style={{ height: Spacing.md }} />
          <Field label="Day rate (optional)" value={rate} onChangeText={setRate} placeholder="18,000 INR" maxLength={50} />
          <Button
            title="Add window"
            disabled={!datesOk}
            onPress={() => run(
              () => api.setAvailability({ available_from: from, available_to: to, status, day_rate: rate.trim() || undefined }),
              () => setRate(''),
            )}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  content: { paddingBottom: 60 },
  section: { padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: Spacing.md },
  emptyLine: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.textMuted, lineHeight: 20, marginBottom: Spacing.md },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginBottom: Spacing.md },
  gearRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  gearName: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: c.text },
  gearMeta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  remove: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.error, padding: Spacing.sm },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, padding: Spacing.lg },
}));
