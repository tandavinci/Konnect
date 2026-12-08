import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ListRow } from './ListRow';
import { Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

export interface Comment {
  id: string;
  comment_text: string;
  commenter_id: string;
  commenter_name: string;
  commenter_raves: number;
  commenter_craft: string;
  commenter_city: string;
  created_at: string;
  pending?: boolean;
}

export function PitchRow({ comment, canMessage, onMessage }: { comment: Comment; canMessage: boolean; onMessage: () => void }) {
  const styles = useStyles();
  return (
    <ListRow style={comment.pending ? styles.pending : undefined}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{comment.commenter_name}</Text>
          <Text style={styles.meta}>
            {[comment.commenter_craft, `${comment.commenter_raves} Raves`, comment.commenter_city].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {canMessage && !comment.pending && (
          <TouchableOpacity style={styles.messageBtn} onPress={onMessage}>
            <Text style={styles.messageBtnText}>Message</Text>
          </TouchableOpacity>
        )}
      </View>
      <Text style={styles.text}>{comment.comment_text}</Text>
      <Text style={styles.date}>{comment.pending ? 'Sending...' : new Date(comment.created_at).toLocaleString()}</Text>
    </ListRow>
  );
}

const useStyles = makeStyles((c) => ({
  pending: { opacity: 0.6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: c.text },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  messageBtn: { borderWidth: 1, borderColor: c.link, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs },
  messageBtnText: { fontFamily: Fonts.uiBold, color: c.link, fontSize: FontSize.xs },
  text: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, lineHeight: 20, marginTop: Spacing.md },
  date: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: c.textMuted, marginTop: Spacing.sm },
}));
