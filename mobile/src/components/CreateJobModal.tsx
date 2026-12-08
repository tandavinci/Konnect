import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, TextInput, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { api } from '../lib/api';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';

export function CreateJobModal({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [craftId] = useState(3);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!title.trim() || !description.trim()) {
      setError('Add a title and a short description first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.createJob({ title: title.trim(), description: description.trim(), target_craft_id: craftId });
      setTitle('');
      setDescription('');
      onCreated();
    } catch (err: any) {
      setError(err.message || "Couldn't post the job. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Post a job</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.cancel}>Cancel</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={styles.input}
            placeholder="Title, e.g. Gaffer for a 3-day ad shoot, Mumbai"
            placeholderTextColor={Colors.textSecondary}
            value={title}
            onChangeText={setTitle}
            autoFocus
          />
          <TextInput
            style={[styles.input, { minHeight: 120, textAlignVertical: 'top' }]}
            placeholder="Dates, location, gear and pay"
            placeholderTextColor={Colors.textSecondary}
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={6}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} disabled={submitting}>
            <Text style={styles.submitText}>{submitting ? 'Posting...' : 'Post job'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.xl, paddingTop: Spacing.xxl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl },
  headerTitle: { fontFamily: Fonts.displayBold, fontSize: FontSize.xxl, color: Colors.textPrimary },
  cancel: { fontFamily: Fonts.uiMedium, color: Colors.primary, fontSize: FontSize.md },
  input: {
    fontFamily: Fonts.ui,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    fontSize: FontSize.md,
    color: Colors.textPrimary,
    marginBottom: Spacing.lg,
  },
  error: { fontFamily: Fonts.ui, color: Colors.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
  submitBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, padding: Spacing.lg, alignItems: 'center', marginTop: Spacing.sm },
  submitText: { fontFamily: Fonts.uiBold, color: Colors.onPrimary, fontSize: FontSize.lg },
});
