import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { api, CrewPackage, PACKAGE_TIERS } from '../lib/api';
import { Button } from './form';
import { SkeletonRows } from './Skeleton';
import { ErrorState, errorText } from './ErrorState';
import { Fonts, FontSize, Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

/** Public profile > Crew packages, with an invite button for people other than the owner. */
export function ProfilePackages({ userId, canInvite }: { userId: string; canInvite: boolean }) {
  const styles = useStyles();
  const [items, setItems] = useState<CrewPackage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);

  function load() {
    setError(null);
    api.getUserPackages(userId).then(setItems).catch((err) => setError(errorText(err)));
  }
  useEffect(load, [userId]);

  async function invite(p: CrewPackage) {
    setBusy(p.id);
    setError(null);
    try {
      await api.invitePackage(p.id);
      setSent((s) => new Set(s).add(p.id));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  if (items === null && error) return <ErrorState message={error} onRetry={load} />;
  if (items === null) return <SkeletonRows count={2} />;
  if (items.length === 0) return <Text style={styles.muted}>No packages published.</Text>;
  return (
    <View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {items.map((p) => (
        <View key={p.id} style={styles.item}>
          <Text style={styles.title}>{PACKAGE_TIERS.find((t) => t.value === p.tier_type)?.label}: {p.title}</Text>
          <Text style={styles.muted}>
            {p.day_rate}/day · {p.shift_hours}h{p.gear_included.length ? ` · ${p.gear_included.join(', ')}` : ''}{p.deliverables ? ` · ${p.deliverables}` : ''}
          </Text>
          {canInvite ? <Button title={sent.has(p.id) ? 'Invited' : 'Invite'} onPress={() => invite(p)} disabled={busy === p.id || sent.has(p.id)} kind="plain" /> : null}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  item: { marginBottom: Spacing.md },
  title: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: c.text },
  muted: { fontFamily: Fonts.ui, color: c.textMuted, fontSize: FontSize.sm },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.sm },
}));
