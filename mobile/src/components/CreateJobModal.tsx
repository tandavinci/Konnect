import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, TextInput, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { api } from '../lib/api';
import { Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';
import { useTheme } from '../context/ThemeContext';

export function CreateJobModal({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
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
            placeholderTextColor={colors.textMuted}
            value={title}
            onChangeText={setTitle}
            autoFocus
          />
          <TextInput
            style={[styles.input, { minHeight: 120, textAlignVertical: 'top' }]}
            placeholder="Dates, location, gear and pay"
            placeholderTextColor={colors.textMuted}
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

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  content: { padding: Spacing.xl, paddingTop: Spacing.xxl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl },
  headerTitle: { fontFamily: Fonts.displayBold, fontSize: FontSize.xxl, color: c.text },
  cancel: { fontFamily: Fonts.uiMedium, color: c.link, fontSize: FontSize.md },
  input: {
    fontFamily: Fonts.ui,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    fontSize: FontSize.md,
    color: c.text,
    marginBottom: Spacing.lg,
  },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
  submitBtn: { backgroundColor: c.primary, borderRadius: BorderRadius.md, padding: Spacing.lg, alignItems: 'center', marginTop: Spacing.sm },
  submitText: { fontFamily: Fonts.uiBold, color: c.onPrimary, fontSize: FontSize.lg },
}));
