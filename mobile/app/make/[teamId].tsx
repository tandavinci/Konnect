import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api, Team, TeamMember } from '../../src/lib/api';
import { subscribeSocket } from '../../src/lib/socket';
import { useAuth } from '../../src/context/AuthContext';
import { Fonts, Spacing, FontSize } from '../../src/constants/theme';
import { makeStyles } from '../../src/constants/makeStyles';
import { SkeletonRows } from '../../src/components/Skeleton';
import { ErrorState, errorText } from '../../src/components/ErrorState';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { ChannelsPanel } from '../../src/components/make/ChannelsPanel';
import { TasksPanel, SchedulePanel, SheetsPanel } from '../../src/components/make/WorkPanels';
import { FilesPanel, CallsPanel } from '../../src/components/make/FilesCallsPanels';

type TeamDetail = Team & { members: TeamMember[] };
const TABS = [
  { id: 'channels', label: 'Channels' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'sheets', label: 'Call sheets' },
  { id: 'files', label: 'Files' },
  { id: 'calls', label: 'Calls' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function MakeTeamScreen() {
  const styles = useStyles();
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const { user } = useAuth();
  const [team, setTeam] = useState<TeamDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('channels');
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    try {
      setTeam(await api.getTeamDetails(teamId!));
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, [teamId]);
  useEffect(() => { load(); }, [load]);

  // Join the team room on every (re)connect; any make_event refreshes the open tab.
  useEffect(() => {
    let held: any = null;
    const onEvent = (e: { team_id?: string }) => { if (!e?.team_id || e.team_id === teamId) setTick((n) => n + 1); };
    const unsubscribe = subscribeSocket((socket) => {
      if (held) { held.off('make_event', onEvent); held = null; }
      if (socket) { socket.emit('join_team', teamId); socket.on('make_event', onEvent); held = socket; }
    });
    return () => { unsubscribe(); if (held) { held.off('make_event', onEvent); held.emit('leave_team', teamId); } };
  }, [teamId]);

  const header = <ScreenHeader title={team?.name || 'Make'} />;
  if (error) return <View style={styles.container}>{header}<ErrorState message={error} onRetry={load} /></View>;
  if (!team || !user) return <View style={styles.container}>{header}<SkeletonRows count={4} /></View>;

  const common = { teamId: teamId!, userId: user.id, ownerId: team.owner_id, tick };
  const crewCount = team.members.length;
  return (
    <View style={styles.container}>
      {header}
      <View style={styles.tabBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map((t) => (
            <TouchableOpacity key={t.id} onPress={() => setTab(t.id)} style={[styles.tab, tab === t.id && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }}>
              <Text style={[styles.tabText, tab === t.id && styles.tabTextOn]}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      <View style={{ flex: 1 }}>
        {tab === 'channels' && <ChannelsPanel {...common} crewCount={crewCount} />}
        {tab === 'tasks' && <TasksPanel {...common} />}
        {tab === 'schedule' && <SchedulePanel teamId={common.teamId} tick={tick} />}
        {tab === 'sheets' && <SheetsPanel teamId={common.teamId} tick={tick} />}
        {tab === 'files' && <FilesPanel teamId={common.teamId} tick={tick} />}
        {tab === 'calls' && <CallsPanel {...common} />}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  tabBar: { borderBottomWidth: 1, borderBottomColor: c.border },
  tabs: { paddingHorizontal: Spacing.lg, gap: Spacing.xl },
  tab: { paddingVertical: Spacing.md, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: c.primary },
  tabText: { fontFamily: Fonts.uiMedium, fontSize: FontSize.md, color: c.textMuted },
  tabTextOn: { color: c.text },
}));
