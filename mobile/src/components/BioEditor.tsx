import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput } from 'react-native';
import { api } from '../lib/api';
import { Fonts, Spacing, FontSize, BorderRadius } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';
import { useTheme } from '../context/ThemeContext';
import { errorText } from './ErrorState';

export function BioEditor({ initialBio, onSaved }: { initialBio: string; onSaved: () => Promise<void> | void }) {
  const styles = useStyles();
  const { colors } = useTheme();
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
            placeholderTextColor={colors.textMuted}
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

const useStyles = makeStyles((c) => ({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  sectionTitle: { fontFamily: Fonts.uiBold, fontSize: 10, letterSpacing: 1, color: c.textMuted },
  editLink: { fontFamily: Fonts.uiMedium, color: c.link, fontSize: FontSize.md },
  bioText: { fontFamily: Fonts.ui, color: c.text, fontSize: FontSize.md, lineHeight: 22 },
  input: { fontFamily: Fonts.ui, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: BorderRadius.md, padding: Spacing.md, color: c.text, fontSize: FontSize.md, minHeight: 100, marginBottom: Spacing.md },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
  actions: { flexDirection: 'row', gap: Spacing.md },
  saveBtn: { backgroundColor: c.primary, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  saveBtnText: { fontFamily: Fonts.uiBold, color: c.onPrimary },
  cancelBtn: { borderWidth: 1, borderColor: c.border, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  cancelBtnText: { fontFamily: Fonts.uiMedium, color: c.textMuted },
}));
