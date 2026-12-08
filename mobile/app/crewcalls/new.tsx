import React, { useState, useEffect, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { api, CrewCallInput } from '../../src/lib/api';
import { makeStyles } from '../../src/constants/makeStyles';
import { SkeletonRows } from '../../src/components/Skeleton';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { CrewCallForm } from '../../src/components/CrewCallForm';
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

  async function create(input: CrewCallInput) {
    const created: any = await api.createCrewCall(input);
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
