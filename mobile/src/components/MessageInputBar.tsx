import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';

export function MessageInputBar({ value, onChange, onSend, placeholder, error }: { value: string; onChange: (v: string) => void; onSend: () => void; placeholder: string; error?: string | null }) {
  return (
    <View style={styles.wrap}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.bar}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={Colors.textSecondary}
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

const styles = StyleSheet.create({
  wrap: { borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.background },
  error: { fontFamily: Fonts.ui, color: Colors.error, fontSize: FontSize.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  bar: { flexDirection: 'row', alignItems: 'flex-end', padding: Spacing.md },
  input: { fontFamily: Fonts.ui, flex: 1, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.lg, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, color: Colors.textPrimary, fontSize: FontSize.md, maxHeight: 100, marginRight: Spacing.sm },
  sendBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, justifyContent: 'center' },
  sendBtnDisabled: { opacity: 0.4 },
  sendBtnText: { fontFamily: Fonts.uiBold, color: Colors.onPrimary, fontSize: FontSize.md },
});
