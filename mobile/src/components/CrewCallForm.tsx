import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import * as Location from 'expo-location';
import { CrewCall, CrewCallInput, Urgency } from '../lib/api';
import { Fonts, Spacing, FontSize } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';
import { errorText } from './ErrorState';
import { CraftPicker, CraftsByDepartment } from './CraftPicker';
import { Button, Field, Segmented, Stepper, TagEditor, Toggle, SectionTitle } from './form';
import { addDays, isoDate, isValidIsoDate, toInputDate } from '../lib/dates';

// "18,000 INR/day" -> 18000. Returns 0 when there is no number to read.
function rateNumber(rate: string | null | undefined): number {
  const m = (rate || '').replace(/,/g, '').match(/\d+/);
  return m ? parseInt(m[0], 10) : 0;
}

const URGENCY = [
  { value: 'urgent', label: 'Urgent' },
  { value: 'normal', label: 'Normal' },
  { value: 'planned', label: 'Planned' },
] as const;

export function CrewCallForm({ crafts, initial, submitLabel, onSubmit }: {
  crafts: CraftsByDepartment;
  initial?: CrewCall;
  submitLabel: string;
  onSubmit: (input: CrewCallInput) => Promise<void>;
}) {
  const styles = useStyles();
  const [title, setTitle] = useState(initial?.title || '');
  const [craftId, setCraftId] = useState<number | null>(initial?.target_craft_id ?? null);
  const [description, setDescription] = useState(initial?.description || '');
  const [skills, setSkills] = useState<string[]>(initial?.required_skills || []);
  const [gear, setGear] = useState<string[]>(initial?.required_equipment || []);
  const [start, setStart] = useState(initial ? toInputDate(initial.start_date) : isoDate(addDays(new Date(), 1)));
  const [end, setEnd] = useState(initial ? toInputDate(initial.end_date) : isoDate(addDays(new Date(), 3)));
  const [city, setCity] = useState(initial?.location_city || '');
  const [state, setState] = useState(initial?.location_state || '');
  const [radius, setRadius] = useState(initial?.radius_km || 25);
  const [urgency, setUrgency] = useState<Urgency>(initial?.urgency || 'normal');
  const initialRate = rateNumber(initial?.day_rate);
  const [rate, setRate] = useState(initialRate);
  const [pin, setPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  const problems: Record<string, string> = {};
  if (title.trim().length < 3) problems.title = 'Give the call a title of at least 3 characters.';
  if (craftId == null) problems.craft = 'Pick the craft you need.';
  if (!isValidIsoDate(start)) problems.start = 'Use a real date like 2025-01-20.';
  if (!isValidIsoDate(end)) problems.end = 'Use a real date like 2025-01-22.';
  else if (isValidIsoDate(start) && end < start) problems.end = 'The wrap date is before the start date.';
  const valid = Object.keys(problems).length === 0;

  async function submit() {
    setTried(true);
    setFormError(null);
    if (!valid) return;
    setBusy(true);
    try {
      const input: CrewCallInput = {
        title: title.trim(),
        description: description.trim() || undefined,
        target_craft_id: craftId!,
        required_skills: skills,
        required_equipment: gear,
        start_date: start,
        end_date: end,
        location_city: city.trim() || undefined,
        location_state: state.trim() || undefined,
        radius_km: radius,
        urgency,
      };
      // Keep the poster's original wording unless they moved the stepper.
      if (rate !== initialRate || !initial) {
        if (rate > 0) input.day_rate = `${rate.toLocaleString('en-IN')} INR`;
      } else if (initial?.day_rate) {
        input.day_rate = initial.day_rate;
      }
      if (pin) {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          setFormError('Location permission was denied. Turn off "Pin to my location" or allow it in settings.');
          setBusy(false);
          return;
        }
        const pos = await Location.getCurrentPositionAsync({});
        input.latitude = pos.coords.latitude;
        input.longitude = pos.coords.longitude;
      }
      await onSubmit(input);
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <SectionTitle>THE JOB</SectionTitle>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Focus puller, 3-day commercial shoot" maxLength={255} error={tried ? problems.title : null} />
      <CraftPicker label="Craft needed" crafts={crafts} value={craftId} onChange={setCraftId} />
      {tried && problems.craft ? <Text style={styles.error}>{problems.craft}</Text> : null}
      <Segmented options={URGENCY as any} value={urgency} onChange={setUrgency} />
      <View style={{ height: Spacing.lg }} />
      <Field label="Details (optional)" value={description} onChangeText={setDescription} placeholder="Call time, wrap, what the day looks like" multiline maxLength={5000} />

      <SectionTitle>WHAT THEY BRING</SectionTitle>
      <TagEditor label="Skills" tags={skills} onChange={setSkills} placeholder="Steadicam, anamorphic" />
      <TagEditor label="Gear" tags={gear} onChange={setGear} placeholder="Own camera package, wireless follow focus" />

      <SectionTitle>WHEN AND WHERE</SectionTitle>
      <Field label="Start (YYYY-MM-DD)" value={start} onChangeText={setStart} autoCapitalize="none" maxLength={10} error={tried ? problems.start : null} />
      <Field label="Wrap (YYYY-MM-DD)" value={end} onChangeText={setEnd} autoCapitalize="none" maxLength={10} error={tried ? problems.end : null} />
      <Field label="City" value={city} onChangeText={setCity} placeholder="Mumbai" autoCapitalize="words" />
      <Field label="State" value={state} onChangeText={setState} placeholder="Maharashtra" autoCapitalize="words" />
      <Stepper label="Search radius" value={radius} onChange={setRadius} step={5} min={5} max={500} format={(v) => `${v} km`} />
      <Toggle
        label="Pin to my current location"
        help="Matches crew within the radius of where you are now. Off keeps the city only."
        value={pin}
        onChange={setPin}
      />

      <SectionTitle>PAY</SectionTitle>
      <Stepper
        label="Day rate"
        value={rate}
        onChange={setRate}
        step={500}
        min={0}
        max={500000}
        format={(v) => (v === 0 ? 'Not listed' : `${v.toLocaleString('en-IN')} INR`)}
      />

      {formError ? <Text style={styles.error}>{formError}</Text> : null}
      <Button title={submitLabel} onPress={submit} busy={busy} />
      {tried && !valid ? <Text style={styles.hint}>Fix the fields marked above, then try again.</Text> : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.lg, paddingBottom: 80 },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
  hint: { fontFamily: Fonts.ui, color: c.textMuted, fontSize: FontSize.sm, marginTop: Spacing.md, textAlign: 'center' },
}));
