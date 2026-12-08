import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ListRow } from './ListRow';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';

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

const styles = StyleSheet.create({
  pending: { opacity: 0.6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  name: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: Colors.textPrimary },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  messageBtn: { borderWidth: 1, borderColor: Colors.primary, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs },
  messageBtnText: { fontFamily: Fonts.uiBold, color: Colors.primary, fontSize: FontSize.xs },
  text: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 20, marginTop: Spacing.md },
  date: { fontFamily: Fonts.ui, fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: Spacing.sm },
});
