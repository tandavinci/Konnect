import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { InterestChips } from './InterestChips';
import { Button, SectionTitle } from './form';
import { SkeletonRows } from './Skeleton';
import { ErrorState, errorText } from './ErrorState';
import { Fonts, FontSize, Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

/** Profile > Interests. Same chips as the first-login picker. */
export function InterestsSection() {
  const styles = useStyles();
  const { refreshUser } = useAuth();
  const [selected, setSelected] = useState<number[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  function load() {
    setLoadError(null);
    api.getMyInterests().then((mine) => setSelected(mine.map((i) => i.id))).catch((err) => setLoadError(errorText(err)));
  }
  useEffect(load, []);

  async function save() {
    if (!selected) return;
    setSaving(true);
    setMessage(null);
    setSaveError(null);
    try {
      await api.setMyInterests(selected);
      await refreshUser();
      setMessage('Interests saved. Your feed will use them from the next refresh.');
    } catch (err) {
      setSaveError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.section}>
      <SectionTitle>INTERESTS</SectionTitle>
      <Text style={styles.help}>Pick 3 to 10. The feed leads with posts, people and calls that match these.</Text>
      {loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : selected === null ? (
        <SkeletonRows count={2} />
      ) : (
        <>
          <InterestChips selected={selected} onChange={setSelected} />
          {saveError ? <Text style={styles.error}>{saveError}</Text> : null}
          {message ? <Text style={styles.help}>{message}</Text> : null}
          <Button title="Save interests" onPress={save} busy={saving} disabled={selected.length < 3} />
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  section: { marginBottom: Spacing.xl },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginVertical: Spacing.sm, lineHeight: 18 },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
}));
