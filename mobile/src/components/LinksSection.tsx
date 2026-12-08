import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { api } from '../lib/api';
import { Button, Field, SectionTitle } from './form';
import { SkeletonRows } from './Skeleton';
import { ErrorState, errorText } from './ErrorState';
import { Fonts, FontSize, Spacing } from '../constants/theme';
import { makeStyles } from '../constants/makeStyles';

interface Row { key: number; label: string; url: string }
const MAX_LINKS = 8;
let nextKey = 1;

/** Profile > Links. Up to 8 https links to work on IMDb, YouTube, Instagram or anywhere else. */
export function LinksSection() {
  const styles = useStyles();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  function load() {
    setLoadError(null);
    api.getMyLinks()
      .then((links) => setRows(links.map((l) => ({ key: nextKey++, label: l.label, url: l.url }))))
      .catch((err) => setLoadError(errorText(err)));
  }
  useEffect(load, []);

  function update(key: number, patch: Partial<Row>) {
    setRows((r) => (r ? r.map((x) => (x.key === key ? { ...x, ...patch } : x)) : r));
  }

  async function save() {
    if (!rows) return;
    setSaving(true);
    setMessage(null);
    setSaveError(null);
    try {
      const saved = await api.setMyLinks(rows.filter((r) => r.label.trim() || r.url.trim()).map((r) => ({ label: r.label.trim(), url: r.url.trim() })));
      setRows(saved.map((l) => ({ key: nextKey++, label: l.label, url: l.url })));
      setMessage('Links saved.');
    } catch (err) {
      setSaveError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.section}>
      <SectionTitle>LINKS TO YOUR WORK</SectionTitle>
      <Text style={styles.help}>IMDb, YouTube, Instagram, Vimeo or any site. Up to {MAX_LINKS}. Full https:// addresses only.</Text>
      {loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : rows === null ? (
        <SkeletonRows count={2} />
      ) : (
        <>
          {rows.length === 0 ? <Text style={styles.help}>No links yet. Add your IMDb page or a showreel so people can see finished work.</Text> : null}
          {rows.map((r, i) => (
            <View key={r.key} style={styles.row}>
              <Field label={`Name ${i + 1}`} value={r.label} onChangeText={(t) => update(r.key, { label: t })} placeholder="Showreel" maxLength={60} />
              <Field label="Address" value={r.url} onChangeText={(t) => update(r.key, { url: t })} placeholder="https://vimeo.com/..." autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={500} />
              <Button title={`Remove link ${i + 1}`} kind="plain" onPress={() => setRows(rows.filter((x) => x.key !== r.key))} />
            </View>
          ))}
          {saveError ? <Text style={styles.error}>{saveError}</Text> : null}
          {message ? <Text style={styles.help}>{message}</Text> : null}
          <Button title="Add a link" kind="plain" onPress={() => setRows([...rows, { key: nextKey++, label: '', url: '' }])} disabled={rows.length >= MAX_LINKS} />
          <Button title="Save links" onPress={save} busy={saving} />
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  section: { marginBottom: Spacing.xl },
  row: { marginBottom: Spacing.md },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginVertical: Spacing.sm, lineHeight: 18 },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
}));
