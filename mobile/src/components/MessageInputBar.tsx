import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';
import { useTheme } from '../context/ThemeContext';

export function MessageInputBar({ value, onChange, onSend, placeholder, error }: { value: string; onChange: (v: string) => void; onSend: () => void; placeholder: string; error?: string | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.bar}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={1000}
        />
        <TouchableOpacity style={[styles.sendBtn, !value.trim() && styles.sendBtnDisabled]} onPress={onSend} disabled={!value.trim()}>
          <Text style={styles.sendBtnText}>Send</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  bar: { flexDirection: 'row', alignItems: 'flex-end', padding: Spacing.md },
  input: { fontFamily: Fonts.ui, flex: 1, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: BorderRadius.lg, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, color: c.text, fontSize: FontSize.md, maxHeight: 100, marginRight: Spacing.sm },
  sendBtn: { backgroundColor: c.primary, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, justifyContent: 'center' },
  sendBtnDisabled: { opacity: 0.4 },
  sendBtnText: { fontFamily: Fonts.uiBold, color: c.onPrimary, fontSize: FontSize.md },
}));
