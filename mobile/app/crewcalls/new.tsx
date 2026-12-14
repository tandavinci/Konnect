import React, { useState, useEffect, useCallback } from 'react';
import { Alert, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { api, CrewCallInput } from '../../src/lib/api';
import { makeStyles } from '../../src/constants/makeStyles';
import { SkeletonRows } from '../../src/components/Skeleton';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { BriefImage, CrewCallForm } from '../../src/components/CrewCallForm';
import { CraftsByDepartment } from '../../src/components/CraftPicker';

export default function NewCrewCallScreen() {
  const styles = useStyles();
  const router = useRouter();
  const [crafts, setCrafts] = useState<CraftsByDepartment | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setCrafts((await api.getCrafts()).departments);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function create(input: CrewCallInput, brief: BriefImage | null) {
    const created: any = await api.createCrewCall(input);
    if (brief) {
      // The call exists now. If the image fails, say so on the call instead of losing the post.
      await api.uploadCrewCallBrief(created.id, brief).catch(() => Alert.alert('Image not attached', "The call is posted, but the brief image didn't attach. Edit the call to try again."));
    }
    router.replace(`/crewcalls/${created.id}`);
  }

  const header = <ScreenHeader title="Post a crew call" />;
  if (error) return <View style={styles.container}>{header}<ErrorState message={error} onRetry={load} /></View>;
  if (!crafts) return <View style={styles.container}>{header}<SkeletonRows count={5} /></View>;
  return (
    <View style={styles.container}>
      {header}
      <CrewCallForm crafts={crafts} submitLabel="Post crew call" onSubmit={create} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({ container: { flex: 1, backgroundColor: c.bg } }));
