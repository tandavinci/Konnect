import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { api, RaveRow } from '../lib/api';
import { SkeletonRows } from './Skeleton';
import { ErrorState, errorText } from './ErrorState';
import { Fonts, FontSize, Spacing, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

/** Public profile > Raves received. "Verified Shoot" marks Raves between people who wrapped a shoot day on the same team. */
export function ProfileRaves({ userId }: { userId: string }) {
  const styles = useStyles();
  const [rows, setRows] = useState<RaveRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    setError(null);
    api.getUserRaves(userId).then((res: { data: RaveRow[] }) => setRows(res.data)).catch((err) => setError(errorText(err)));
  }
  useEffect(load, [userId]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (rows === null) return <SkeletonRows count={2} />;
  if (rows.length === 0) return <Text style={styles.muted}>No Raves yet. A Rave from someone you worked with shows here.</Text>;
  return (
    <View>
      {rows.map((r) => (
        <View key={r.id} style={styles.item}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{r.giver_name ?? 'Someone'}</Text>
            <Text style={styles.muted}>{[r.giver_craft, new Date(r.created_at).toLocaleDateString()].filter(Boolean).join(' · ')}</Text>
          </View>
          {r.verified_shoot ? <Text style={styles.badge}>Verified Shoot</Text> : null}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md },
  title: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: c.text },
  muted: { fontFamily: Fonts.ui, color: c.textMuted, fontSize: FontSize.sm },
  badge: { fontFamily: Fonts.uiBold, fontSize: FontSize.sm, color: c.textMuted, borderWidth: 1, borderColor: c.border, borderRadius: BorderRadius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 2 },
}));
