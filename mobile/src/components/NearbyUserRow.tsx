import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ListRow } from './ListRow';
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
    </ListRow>
  );
}

const useStyles = makeStyles((c) => ({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: c.text, flex: 1 },
  raves: { fontFamily: Fonts.uiMedium, fontSize: FontSize.sm, color: c.amberText, marginLeft: Spacing.sm },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
}));
