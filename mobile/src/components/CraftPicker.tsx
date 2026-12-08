import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Chip, Label } from './form';
import { Fonts, Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

// GET /crafts returns { [department]: [{ id, craft_name }] }.
export type CraftsByDepartment = Record<string, { id: number; craft_name: string }[]>;

export function craftName(crafts: CraftsByDepartment | null, id: number | null | undefined): string | null {
  if (!crafts || id == null) return null;
  for (const list of Object.values(crafts)) {
    const hit = list.find((c) => c.id === id);
    if (hit) return hit.craft_name;
  }
  return null;
}

export function CraftPicker({ label, crafts, value, onChange, allowNone }: { label: string; crafts: CraftsByDepartment; value: number | null; onChange: (id: number | null) => void; allowNone?: boolean }) {
  const styles = useStyles();
  return (
    <View style={{ marginBottom: Spacing.lg }}>
      <Label>{label}</Label>
      {allowNone && <View style={styles.wrap}><Chip label="None" selected={value == null} onPress={() => onChange(null)} /></View>}
      {Object.entries(crafts).map(([dept, list]) => (
        <View key={dept} style={{ marginTop: Spacing.sm }}>
          <Text style={styles.dept}>{dept.toUpperCase()}</Text>
          <View style={styles.wrap}>
            {list.map((c) => <Chip key={c.id} label={c.craft_name} selected={value === c.id} onPress={() => onChange(c.id)} />)}
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  dept: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.amberText, marginBottom: Spacing.xs },
}));
