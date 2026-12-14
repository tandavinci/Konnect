import React, { useState, useEffect, useCallback } from 'react';
import { Alert, View, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { api, CrewCall, CrewCallInput } from '../../../src/lib/api';
import { makeStyles } from '../../../src/constants/makeStyles';
import { SkeletonRows } from '../../../src/components/Skeleton';
import { ErrorState, errorText } from '../../../src/components/ErrorState';
import { ScreenHeader } from '../../../src/components/ScreenHeader';
import { BriefImage, CrewCallForm } from '../../../src/components/CrewCallForm';
import { CraftsByDepartment } from '../../../src/components/CraftPicker';

export default function EditCrewCallScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [crafts, setCrafts] = useState<CraftsByDepartment | null>(null);
  const [call, setCall] = useState<CrewCall | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [c, k] = await Promise.all([api.getCrewCall(id!), api.getCrafts()]);
      setCall(c as CrewCall);
      setCrafts(k.departments);
    } catch (err) {
      setError(errorText(err));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function save(input: CrewCallInput, brief: BriefImage | null) {
    await api.updateCrewCall(id!, input);
    if (brief) {
      await api.uploadCrewCallBrief(id!, brief).catch(() => Alert.alert('Image not attached', "Saved, but the brief image didn't attach. Try the upload again."));
    }
    router.back();
  }

  const header = <ScreenHeader title="Edit crew call" />;
  if (error) return <View style={styles.container}>{header}<ErrorState message={error} onRetry={load} /></View>;
  if (!crafts || !call) return <View style={styles.container}>{header}<SkeletonRows count={5} /></View>;
  return (
    <View style={styles.container}>
      {header}
      <CrewCallForm crafts={crafts} initial={call} submitLabel="Save changes" onSubmit={save} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({ container: { flex: 1, backgroundColor: c.bg } }));
