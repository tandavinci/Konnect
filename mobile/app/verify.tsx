import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { api, VerificationStatus } from '../src/lib/api';
import { useAuth } from '../src/context/AuthContext';
import { Fonts, FontSize, Spacing } from '../src/constants/theme';
import { makeStyles } from '../src/constants/makeStyles';
import { SkeletonRows } from '../src/components/Skeleton';
import { ErrorState, errorText } from '../src/components/ErrorState';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Button, Toggle } from '../src/components/form';

export default function VerifyScreen() {
  const styles = useStyles();
  const { refreshUser } = useAuth();
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setStatus(await api.getVerificationStatus());
    } catch (err) {
      setLoadError(errorText(err));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // The vendor check runs in the browser sheet. Look for the result every 5 seconds meanwhile.
  useEffect(() => {
    if (status?.status !== 'pending' || status.is_stub) return;
    const t = setInterval(async () => {
      try {
        const next = await api.getVerificationStatus();
        setStatus(next);
        if (next.verified) refreshUser();
      } catch {}
    }, 5000);
    return () => clearInterval(t);
  }, [status, refreshUser]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      await load();
      await refreshUser();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    await act(async () => {
      const started = await api.startVerification();
      // expo-web-browser works in Expo Go; the hosted flow needs no native module.
      if (started.url) await WebBrowser.openBrowserAsync(started.url);
    });
  }

  const header = <ScreenHeader title="Verify your identity" />;
  if (loadError) return <View style={styles.container}>{header}<ErrorState message={loadError} onRetry={load} /></View>;
  if (!status) return <View style={styles.container}>{header}<SkeletonRows count={3} /></View>;

  return (
    <View style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        {status.is_stub ? <Text style={styles.testMode}>TEST MODE: NO REAL ID CHECK</Text> : null}
        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
        {status.verified ? (
          <>
            <Text style={styles.title}>You are verified</Text>
            <Text style={styles.help}>You can follow people and comment now. Konnect keeps only the result, not your ID or face images.</Text>
            <Button title="Withdraw and delete my record" kind="danger" onPress={() => act(() => api.withdrawVerification())} busy={busy} />
          </>
        ) : status.status === 'pending' ? (
          <>
            <Text style={styles.title}>Check in progress</Text>
            {status.is_stub ? (
              <>
                <Text style={styles.help}>Test mode skips the ID and face scan. Finish the check to see the verified state.</Text>
                <Button title="Finish test verification" onPress={() => act(() => api.completeStubVerification('verified'))} busy={busy} />
                <View style={{ height: Spacing.sm }} />
                <Button title="Fail the test check" kind="plain" onPress={() => act(() => api.completeStubVerification('rejected'))} disabled={busy} />
              </>
            ) : (
              <>
                <Text style={styles.help}>Finish the ID and face scan in the browser sheet. This screen updates when the result arrives.</Text>
                <Button title="Open the check again" kind="plain" onPress={start} disabled={busy} />
              </>
            )}
          </>
        ) : (
          <>
            <Text style={styles.title}>What happens</Text>
            {status.status === 'rejected' ? <Text style={styles.error}>The last check did not pass. You can try again.</Text> : null}
            <Text style={styles.help}>{status.purpose}</Text>
            <Toggle label="I agree to this check for the purpose above" value={consent} onChange={setConsent} />
            <View style={{ height: Spacing.md }} />
            <Button title="Start verification" onPress={start} busy={busy} disabled={!consent} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  content: { padding: Spacing.lg, paddingBottom: 60 },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.title, color: c.text, marginBottom: Spacing.sm },
  help: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.textMuted, lineHeight: 21, marginBottom: Spacing.lg },
  testMode: { fontFamily: Fonts.uiBold, fontSize: 11, letterSpacing: 1, color: c.amberText, marginBottom: Spacing.md },
  error: { fontFamily: Fonts.ui, color: c.error, fontSize: FontSize.sm, marginBottom: Spacing.md },
}));
