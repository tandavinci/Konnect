import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ListRow } from './ListRow';
import { Fonts, Spacing, FontSize } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

export interface Job {
  id: string;
  title: string;
  description: string;
  status: string;
  poster_name: string;
  poster_raves: number;
  target_craft: string;
  department: string;
  comment_count: number;
  created_at: string;
}

export function JobRow({ job, onPress }: { job: Job; onPress: () => void }) {
  const styles = useStyles();
  return (
    <ListRow onPress={onPress}>
      {job.target_craft ? <Text style={styles.craft}>{job.target_craft.toUpperCase()}</Text> : null}
      <Text style={styles.title}>{job.title}</Text>
      <Text style={styles.poster}>{job.poster_name} · {job.poster_raves} Raves</Text>
      <Text style={styles.desc} numberOfLines={2}>{job.description}</Text>
      <View style={styles.footer}>
        <Text style={styles.footerText}>{job.comment_count} pitches</Text>
        <Text style={styles.footerText}>{new Date(job.created_at).toLocaleDateString()}</Text>
      </View>
    </ListRow>
  );
}

const useStyles = makeStyles((c) => ({
  craft: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.link, marginBottom: 2 },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.xl, color: c.text },
  poster: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  desc: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, marginTop: Spacing.sm, lineHeight: 20 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.md },
  footerText: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted },
}));
