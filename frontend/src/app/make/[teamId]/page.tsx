'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import type { Socket } from 'socket.io-client';
import { api, Team, TeamMember } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { subscribeSocket } from '@/lib/socket';
import { useAuth } from '@/context/AuthContext';
import { SkeletonBlock, SkeletonRows } from '@/components/Skeleton';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';
import ChannelsTab from '@/components/make/ChannelsTab';
import TasksTab from '@/components/make/TasksTab';
import ScheduleTab from '@/components/make/ScheduleTab';
import CallSheetsTab from '@/components/make/CallSheetsTab';
import FilesTab from '@/components/make/FilesTab';
import CallsTab from '@/components/make/CallsTab';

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

export default function MakeTeamPage() {
  return (
    <RequireAuth what="open Make">
      <MakeTeam />
    </RequireAuth>
  );
}

function MakeTeam() {
  const { teamId } = useParams<{ teamId: string }>();
  const { user } = useAuth();
  const [team, setTeam] = useState<TeamDetail | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<TabId>('channels');
  const [sheetDay, setSheetDay] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setError('');
    setTeam(null);
    try {
      setTeam(await api.getTeamDetails(teamId));
    } catch (err) {
      setError(errorText(err, "Couldn't open this team. Try again."));
    }
  }, [teamId]);
  useEffect(() => { load(); }, [load]);

  // Join the team room on every (re)connect and refresh open tabs when something changes.
  useEffect(() => {
    const held: { socket: Socket | null } = { socket: null };
    const onEvent = (e: { team_id?: string }) => { if (!e.team_id || e.team_id === teamId) setTick((n) => n + 1); };
    const unsubscribe = subscribeSocket((socket) => {
      if (held.socket) { held.socket.off('make_event', onEvent); held.socket = null; }
      if (socket) { socket.emit('join_team', teamId); socket.on('make_event', onEvent); held.socket = socket; }
    });
    return () => {
      unsubscribe();
      if (held.socket) { held.socket.off('make_event', onEvent); held.socket.emit('leave_team', teamId); }
    };
  }, [teamId]);

  const openSheet = useCallback((dayId: string) => { setSheetDay(dayId); setTab('sheets'); }, []);

  if (error) {
    return (
      <div className="container page">
        <ErrorState message={error} onRetry={load} />
        <Link href="/make" className="btn-link">Back to Make</Link>
      </div>
    );
  }
  if (!team || !user) {
    return (
      <div className="container page" role="status" aria-label="Loading team">
        <SkeletonBlock width="40%" height={32} />
        <div style={{ marginTop: '24px' }}><SkeletonRows count={3} /></div>
      </div>
    );
  }

  const ctx = { teamId, userId: user.id, ownerId: team.owner_id, members: team.members, tick };
  return (
    <div className="container page">
      <p className="no-print" style={{ marginBottom: '12px' }}><Link href="/make" className="btn-link">All teams</Link></p>
      <header style={{ marginBottom: '20px' }}>
        <h1>{team.name}</h1>
        <p className="muted" style={{ marginTop: '2px' }}>
          {team.members.length} on the team. <Link href={`/teams/${teamId}`}>Crew and members</Link>
        </p>
      </header>
      <div className="make-tabs" role="tablist" aria-label="Make sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls="make-panel" className="make-tab" onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div id="make-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'channels' && <ChannelsTab ctx={ctx} />}
        {tab === 'tasks' && <TasksTab ctx={ctx} />}
        {tab === 'schedule' && <ScheduleTab ctx={ctx} onOpenSheet={openSheet} />}
        {tab === 'sheets' && <CallSheetsTab ctx={ctx} dayId={sheetDay} onPick={setSheetDay} />}
        {tab === 'files' && <FilesTab ctx={ctx} />}
        {tab === 'calls' && <CallsTab ctx={ctx} />}
      </div>
    </div>
  );
}
