import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';

// Calls onSubmit with the pitch text; resolves false if the send failed so the text stays put.
export function PitchForm({ onSubmit }: { onSubmit: (text: string) => Promise<string | null> }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    const pitch = text.trim();
    if (pitch.length < 10) {
      setError('Write at least 10 characters: who you are, your gear, your rate.');
      return;
    }
    setError(null);
    setText('');
    const failure = await onSubmit(pitch);
    if (failure) {
      setText(pitch);
      setError(failure);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>SEND A PITCH</Text>
      <TextInput
        style={styles.input}
        placeholder="Who you are, gear you bring, day rate"
        placeholderTextColor={Colors.textSecondary}
        value={text}
        onChangeText={setText}
        multiline
        numberOfLines={4}
        textAlignVertical="top"
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} activeOpacity={0.7}>
        <Text style={styles.submitText}>Send pitch</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: Spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  title: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: Colors.textSecondary, marginBottom: Spacing.sm },
  input: { fontFamily: Fonts.ui, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.textPrimary, fontSize: FontSize.md, minHeight: 100, marginBottom: Spacing.md },
  error: { fontFamily: Fonts.ui, color: Colors.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
  submitBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, padding: Spacing.md, alignItems: 'center' },
  submitText: { fontFamily: Fonts.uiBold, color: Colors.onPrimary, fontSize: FontSize.md },
});
