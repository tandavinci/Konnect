import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput } from 'react-native';
import { api } from '../lib/api';
import { Colors, Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';
import { errorText } from './ErrorState';

export function BioEditor({ initialBio, onSaved }: { initialBio: string; onSaved: () => Promise<void> | void }) {
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState(initialBio);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setBio(initialBio); }, [initialBio]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.updateProfile({ bio });
      await onSaved();
      setEditing(false);
    } catch (err: any) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View>
      <View style={styles.header}>
        <Text style={styles.sectionTitle}>BIO</Text>
        {!editing && (
          <TouchableOpacity onPress={() => setEditing(true)}>
            <Text style={styles.editLink}>Edit</Text>
          </TouchableOpacity>
        )}
      </View>
      {editing ? (
        <View>
          <TextInput
            style={styles.input}
            value={bio}
            onChangeText={setBio}
            placeholder="Credits, gear you own, cities you work in"
            placeholderTextColor={Colors.textSecondary}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            autoFocus
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving}>
              <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => { setEditing(false); setBio(initialBio); setError(null); }}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <Text style={styles.bioText}>{bio || 'No bio yet. Add your credits and the gear you own.'}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  sectionTitle: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: Colors.textSecondary },
  editLink: { fontFamily: Fonts.uiMedium, color: Colors.primary, fontSize: FontSize.md },
  bioText: { fontFamily: Fonts.ui, color: Colors.textPrimary, fontSize: FontSize.md, lineHeight: 22 },
  input: { fontFamily: Fonts.ui, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.textPrimary, fontSize: FontSize.md, minHeight: 100, marginBottom: Spacing.md },
  error: { fontFamily: Fonts.ui, color: Colors.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
  actions: { flexDirection: 'row', gap: Spacing.md },
  saveBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  saveBtnText: { fontFamily: Fonts.uiBold, color: Colors.onPrimary },
  cancelBtn: { borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  cancelBtnText: { fontFamily: Fonts.uiMedium, color: Colors.textSecondary },
});
