import React, { useCallback, useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { api, CrewPackage, PackageTier, PACKAGE_TIERS } from '../lib/api';
import { Button, Field, SectionTitle, Segmented } from './form';
import { SkeletonRows } from './Skeleton';
import { ErrorState, errorText } from './ErrorState';
import { Fonts, FontSize, Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

const tierLabel = (t: PackageTier) => PACKAGE_TIERS.find((x) => x.value === t)?.label ?? t;

/** Profile > Crew packages. Up to three rate-card tiers: Crew Only, Crew + Core Kit, Full Turnkey Unit. */
export function PackagesSection() {
  const styles = useStyles();
  const [items, setItems] = useState<CrewPackage[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [tier, setTier] = useState<PackageTier>('crew_only');
  const [title, setTitle] = useState('');
  const [rate, setRate] = useState('');
  const [shift, setShift] = useState<'8' | '12'>('12');
  const [gear, setGear] = useState('');
  const [deliverables, setDeliverables] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoadError(null);
    api.getMyPackages().then(setItems).catch((err) => setLoadError(errorText(err)));
  }, []);
  useEffect(load, [load]);

  const taken = new Set((items ?? []).map((p) => p.tier_type));
  const free = PACKAGE_TIERS.filter((t) => !taken.has(t.value));
  useEffect(() => {
    if (editing === null && free.length && !free.some((f) => f.value === tier)) setTier(free[0].value);
  }, [editing, free, tier]);

  function reset() {
    setEditing(null); setTitle(''); setRate(''); setShift('12'); setGear(''); setDeliverables('');
  }
  function startEdit(p: CrewPackage) {
    setEditing(p.id); setTier(p.tier_type); setTitle(p.title); setRate(String(p.day_rate)); setShift(String(p.shift_hours) as '8' | '12');
    setGear(p.gear_included.join(', ')); setDeliverables(p.deliverables ?? '');
  }

  const rateNum = Number(rate);
  const valid = title.trim().length >= 2 && Number.isInteger(rateNum) && rateNum > 0 && (editing !== null || free.some((f) => f.value === tier));

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setActionError(null);
    const gear_included = gear.split(',').map((g) => g.trim()).filter(Boolean);
    const shift_hours = Number(shift) as 8 | 12;
    try {
      if (editing) {
        await api.updatePackage(editing, { title: title.trim(), day_rate: rateNum, shift_hours, gear_included, deliverables: deliverables.trim() });
      } else {
        await api.createPackage({ title: title.trim(), tier_type: tier, day_rate: rateNum, shift_hours, gear_included, deliverables: deliverables.trim() || undefined });
      }
      setItems(await api.getMyPackages());
      reset();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: CrewPackage) {
    setActionError(null);
    try {
      await api.deletePackage(p.id);
      setItems(await api.getMyPackages());
      if (editing === p.id) reset();
    } catch (err) {
      setActionError(errorText(err));
    }
  }

  return (
    <View style={styles.section}>
      <SectionTitle>CREW PACKAGES</SectionTitle>
      <Text style={styles.help}>Publish up to three day-rate tiers. Producers can filter nearby crew by tier and invite you to one.</Text>
      {loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : items === null ? (
        <SkeletonRows count={2} />
      ) : (
        <>
          {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
          {items.length === 0 ? (
            <Text style={styles.help}>No packages yet. Start with Crew Only, then add the kit you bring and a full unit if you run one.</Text>
          ) : (
            items.map((p) => (
              <View key={p.id} style={styles.item}>
                <Text style={styles.itemTitle}>{tierLabel(p.tier_type)}: {p.title}</Text>
                <Text style={styles.help}>{p.day_rate}/day · {p.shift_hours}h{p.gear_included.length ? ` · ${p.gear_included.join(', ')}` : ''}</Text>
                <View style={styles.actions}>
                  <Button title={`Edit ${tierLabel(p.tier_type)}`} kind="plain" onPress={() => startEdit(p)} />
                  <Button title={`Remove ${tierLabel(p.tier_type)}`} kind="plain" onPress={() => remove(p)} />
                </View>
              </View>
            ))
          )}
          {editing !== null || free.length > 0 ? (
            <View>
              {editing === null ? (
                <Segmented options={free.map((t) => ({ value: t.value, label: t.label }))} value={tier} onChange={setTier} />
              ) : null}
              <Field label="Package name" value={title} onChangeText={setTitle} maxLength={120} placeholder="DOP with RED Komodo and primes" />
              <Field label="Day rate" value={rate} onChangeText={(t) => setRate(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} placeholder="25000" />
              <Segmented options={[{ value: '8', label: '8h shift' }, { value: '12', label: '12h shift' }]} value={shift} onChange={setShift} />
              <Field label="Gear included (comma separated)" value={gear} onChangeText={setGear} placeholder="RED Komodo, Cooke S4/i set" />
              <Field label="Deliverables (optional)" value={deliverables} onChangeText={setDeliverables} maxLength={1000} placeholder="Rushes on SSD each night" />
              <Button title={editing ? 'Save package' : 'Add package'} onPress={submit} busy={busy} disabled={!valid} />
              {editing ? <Button title="Cancel" kind="plain" onPress={reset} /> : null}
            </View>
          ) : (
            <Text style={styles.help}>All three tiers are published. Edit or remove one to change it.</Text>
          )}
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  section: { marginBottom: Spacing.xl },
  item: { marginBottom: Spacing.md },
  itemTitle: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: c.text },
  actions: { flexDirection: 'row', gap: Spacing.md },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginVertical: Spacing.sm, lineHeight: 18 },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
}));
