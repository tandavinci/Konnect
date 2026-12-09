import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, FlatList, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { api, MakeTask, ShootDay, TaskStatus, CallSheetSummary } from '../../lib/api';
import { Fonts, Spacing, FontSize, BorderRadius } from '../../constants/theme';
import { makeStyles } from '../../constants/makeStyles';
import { SkeletonRows } from '../Skeleton';
import { EmptyState } from '../EmptyState';
import { ErrorState, errorText } from '../ErrorState';
import { ListRow } from '../ListRow';
import { Button, Field } from '../form';

const STATUSES: { value: TaskStatus; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'doing', label: 'Doing' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
];

/** Load a list now and again whenever `tick` (a make_event) changes. */
function useList<T>(fetcher: () => Promise<T[]>, tick: number) {
  const [data, setData] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setData(await fetcher()); setError(null); } catch (err) { setError(errorText(err)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  useEffect(() => { load(); }, [load]);
  return { data, setData, error, reload: load };
}

export function TasksPanel({ teamId, userId, ownerId, tick }: { teamId: string; userId: string; ownerId: string; tick: number }) {
  const styles = useStyles();
  const { data, setData, error, reload } = useList(() => api.makeTasks(teamId), tick);
  const [title, setTitle] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add() {
    if (!title.trim()) return;
    setBusy(true);
    try {
      await api.makeCreateTask(teamId, { title: title.trim() });
      setTitle('');
      setFormError(null);
      await reload();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function move(task: MakeTask, status: TaskStatus) {
    const before = data;
    setData((prev) => (prev || []).map((t) => (t.id === task.id ? { ...t, status } : t)));
    try { await api.makeUpdateTask(teamId, task.id, { status }); } catch (err) { setData(before); setFormError(errorText(err)); }
  }

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <SkeletonRows count={4} />;
  return (
    <FlatList
      data={data}
      keyExtractor={(t) => t.id}
      ListHeaderComponent={
        <View style={styles.pad}>
          <Field label="New task" value={title} onChangeText={setTitle} placeholder="Confirm lens kit with the rental house" error={formError} />
          <Button title="Add task" onPress={add} busy={busy} disabled={!title.trim()} />
        </View>
      }
      ListEmptyComponent={<EmptyState title="No tasks yet" help="Add the first one: a permit, a rental booking, a recce." />}
      renderItem={({ item }) => (
        <ListRow>
          <Text style={[styles.title, item.status === 'done' && styles.done]}>{item.title}</Text>
          <Text style={styles.meta}>{[item.assignee_name, item.due_date ? `due ${item.due_date}` : null, item.priority === 'high' ? 'high priority' : null].filter(Boolean).join(' · ') || 'Unassigned'}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
            {STATUSES.map((s) => (
              <TouchableOpacity key={s.value} onPress={() => move(item, s.value)} style={[styles.chip, item.status === s.value && styles.chipOn]} accessibilityLabel={`${s.label} for ${item.title}`}>
                <Text style={[styles.chipText, item.status === s.value && styles.chipTextOn]}>{s.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </ListRow>
      )}
    />
  );
}

export function SchedulePanel({ teamId, tick }: { teamId: string; tick: number }) {
  const styles = useStyles();
  const { data, error, reload } = useList(() => api.makeShootDays(teamId), tick);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <SkeletonRows count={3} />;
  return (
    <FlatList
      data={data}
      keyExtractor={(d: ShootDay) => d.id}
      ListEmptyComponent={<EmptyState title="No shoot days yet" help="The team owner adds shoot days on the web. You are told when one is added or moved." />}
      renderItem={({ item }) => (
        <ListRow>
          <Text style={styles.title}>{item.shoot_date}</Text>
          <Text style={styles.body}>{item.title}</Text>
          <Text style={styles.meta}>{[item.call_time ? `Call ${item.call_time.slice(0, 5)}` : null, item.wrap_time ? `Wrap ${item.wrap_time.slice(0, 5)}` : null, item.location_name, item.status !== 'planned' ? item.status : null].filter(Boolean).join(' · ')}</Text>
        </ListRow>
      )}
    />
  );
}

export function SheetsPanel({ teamId, tick }: { teamId: string; tick: number }) {
  const styles = useStyles();
  const router = useRouter();
  const { data, error, reload } = useList(() => api.makeSheets(teamId), tick);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <SkeletonRows count={3} />;
  return (
    <FlatList
      data={data}
      keyExtractor={(s: CallSheetSummary) => s.id}
      ListEmptyComponent={<EmptyState title="No call sheets yet" help="Published call sheets show up here, and you are told when one goes out." />}
      renderItem={({ item }) => (
        <ListRow onPress={() => router.push({ pathname: '/make/call-sheet/[id]', params: { id: item.id, teamId } } as any)}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.meta}>{item.shoot_date} · {item.status === 'published' ? `version ${item.version}` : 'draft'}</Text>
        </ListRow>
      )}
    />
  );
}

const useStyles = makeStyles((c) => ({
  pad: { padding: Spacing.lg, gap: Spacing.sm },
  title: { fontFamily: Fonts.displayBold, fontSize: FontSize.lg, color: c.text },
  done: { color: c.textMuted, textDecorationLine: 'line-through' },
  body: { fontFamily: Fonts.ui, fontSize: FontSize.md, color: c.text, marginTop: 2 },
  meta: { fontFamily: Fonts.ui, fontSize: FontSize.sm, color: c.textMuted, marginTop: 2 },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 4, borderWidth: 1, borderColor: c.borderStrong, borderRadius: BorderRadius.full },
  chipOn: { backgroundColor: c.text, borderColor: c.text },
  chipText: { fontFamily: Fonts.uiMedium, fontSize: FontSize.xs, color: c.text },
  chipTextOn: { color: c.bg },
}));
