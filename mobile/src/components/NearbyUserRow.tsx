import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ListRow } from './ListRow';
import { PACKAGE_TIERS } from '../lib/api';
import { Fonts, Spacing, FontSize } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

export interface NearbyUser {
  id: string;
  full_name: string;
  total_raves: number;
  craft_name: string;
  home_city: string;
  home_state: string;
  distance_km?: number;
  packages?: { id: string; tier_type: string; day_rate: number; shift_hours: number }[];
}

export function NearbyUserRow({ user, onPress }: { user: NearbyUser; onPress: () => void }) {
  const styles = useStyles();
  const place = user.distance_km != null ? `${user.distance_km.toFixed(1)} km away` : user.home_city;
  return (
    <ListRow onPress={onPress}>
      <View style={styles.top}>
        <Text style={styles.name}>{user.full_name}</Text>
        <Text style={styles.raves}>{user.total_raves} Raves</Text>
      </View>
      <Text style={styles.meta}>{[user.craft_name, place].filter(Boolean).join(' · ')}</Text>
      {user.packages && user.packages.length > 0 ? (
        <Text style={styles.meta}>{user.packages.map((p) => `${PACKAGE_TIERS.find((t) => t.value === p.tier_type)?.label} ${p.day_rate}/day, ${p.shift_hours}h`).join(' · ')}</Text>
      ) : null}
    </ListRow>
  );
}

const useStyles = makeStyles((c) => ({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: c.text, flex: 1 },
  raves: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.amberText, marginLeft: Spacing.sm },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
}));
