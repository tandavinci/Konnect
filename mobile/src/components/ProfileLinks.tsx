import React from 'react';
import { View, Text, TouchableOpacity, Linking } from 'react-native';
import type { ProfileLink } from '../lib/api';
import { Fonts, FontSize, Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

const PLATFORM_LABEL: Record<ProfileLink['platform'], string> = {
  imdb: 'IMDB', youtube: 'YOUTUBE', instagram: 'INSTAGRAM', vimeo: 'VIMEO', website: 'WEBSITE',
};

export function ProfileLinks({ links }: { links: ProfileLink[] }) {
  const styles = useStyles();
  if (links.length === 0) return <Text style={styles.muted}>No links yet.</Text>;
  return (
    <View>
      {links.map((l) => (
        <TouchableOpacity key={l.id} style={styles.row} onPress={() => Linking.openURL(l.url)} accessibilityRole="link" accessibilityLabel={`${l.label}, opens ${PLATFORM_LABEL[l.platform]}`}>
          <Text style={styles.platform}>{PLATFORM_LABEL[l.platform]}</Text>
          <Text style={styles.label}>{l.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { paddingVertical: Spacing.sm },
  platform: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.amberText },
  label: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: c.link, marginTop: 2 },
  muted: { fontFamily: Fonts.ui, color: c.textMuted, fontSize: FontSize.sm },
}));
