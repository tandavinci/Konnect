import React, { useCallback, useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { api, Interest } from '../lib/api';
import { Chip, Label } from './form';
import { SkeletonRows } from './Skeleton';
import { ErrorState, errorText } from './ErrorState';
import { Fonts, FontSize, Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

const GROUPS: { kind: Interest['kind']; title: string }[] = [
  { kind: 'craft', title: 'Crafts' },
  { kind: 'genre', title: 'Genres and formats' },
  { kind: 'topic', title: 'Topics' },
];

export function useInterests() {
  const [interests, setInterests] = useState<Interest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setInterests(await api.getInterests());
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { interests, error, reload: load };
}

export function InterestChips({
  selected, onChange, max = 10, groups,
}: {
  selected: number[];
  onChange: (ids: number[]) => void;
  max?: number;
  groups?: Interest['kind'][];
}) {
  const styles = useStyles();
  const { interests, error, reload } = useInterests();
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!interests) return <SkeletonRows count={3} />;

  const atMax = selected.length >= max;
  function toggle(id: number) {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else if (!atMax) onChange([...selected, id]);
  }

  return (
    <View>
      {GROUPS.filter((g) => !groups || groups.includes(g.kind)).map((g) => (
        <View key={g.kind} style={{ marginBottom: Spacing.lg }}>
          <Label>{g.title}</Label>
          <View style={styles.wrap}>
            {interests.filter((i) => i.kind === g.kind).map((i) => (
              <Chip key={i.id} label={i.label} selected={selected.includes(i.id)} onPress={() => toggle(i.id)} />
            ))}
          </View>
        </View>
      ))}
      <Text style={styles.count}>{selected.length} of {max} picked</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  count: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted },
}));
