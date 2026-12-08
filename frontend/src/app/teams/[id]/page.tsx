'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, Team, TeamMember, TeamMessage } from '@/lib/api';
import { errorText } from '@/lib/errors';
import type { Socket } from 'socket.io-client';
import { subscribeSocket } from '@/lib/socket';
import { useAuth } from '@/context/AuthContext';
import { SkeletonRows, SkeletonBlock } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import ConfirmDialog from '@/components/ConfirmDialog';
import RequireAuth from '@/components/RequireAuth';

type TeamDetail = Team & { members: TeamMember[] };

export default function TeamPage() {
  return (
    <RequireAuth what="open a team">
      <TeamView />
    </RequireAuth>
  );
}

function TeamView() {
  const { id: teamId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [team, setTeam] = useState<TeamDetail | null>(null);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [memberError, setMemberError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [detail, msgs] = await Promise.all([api.getTeamDetails(teamId), api.getTeamMessages(teamId)]);
      setTeam(detail);
      setMessages(msgs || []);
    } catch (err) {
      setError(errorText(err, "Couldn't load this team. Try again."));
    } finally {
      setLoading(false);
    }
  }, [teamId]);
  useEffect(() => { load(); }, [load]);

  // Join the team room every time the socket (re)connects.
  useEffect(() => {
    const state: { joined: Socket | null } = { joined: null };
    const onMessage = (msg: TeamMessage) => {
      if (msg.team_id && msg.team_id !== teamId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    const unsubscribe = subscribeSocket((socket) => {
      if (state.joined) { state.joined.off('team_message', onMessage); state.joined = null; }
      if (socket) {
        socket.emit('join_team', teamId);
        socket.on('team_message', onMessage);
        state.joined = socket;
      }
    });
    return () => {
      unsubscribe();
      if (state.joined) { state.joined.off('team_message', onMessage); state.joined.emit('leave_team', teamId); }
    };
  }, [teamId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError('');
    try {
      const sent = await api.sendTeamMessage(teamId, text);
      // Show it even if the socket echo is late or the socket is down.
      if (sent?.id) setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, { ...sent, sender_name: sent.sender_name || user?.full_name }]));
      setDraft('');
    } catch (err) {
      // The text stays in the box so nothing is lost.
      setSendError(errorText(err, "Couldn't send. Check your connection and try again."));
    } finally {
      setSending(false);
    }
  }

  async function removeMember() {
    if (!removing) return;
    setRemoveBusy(true);
    setMemberError('');
    try {
      await api.removeTeamMember(teamId, removing.user_id);
      setRemoving(null);
      const detail = await api.getTeamDetails(teamId);
      setTeam(detail);
    } catch (err) {
      setRemoving(null);
      setMemberError(errorText(err, "Couldn't remove that person. Try again."));
    } finally {
      setRemoveBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="container page" role="status" aria-label="Loading team">
        <SkeletonBlock width="40%" height={32} />
        <div style={{ marginTop: '24px' }}><SkeletonRows count={3} /></div>
      </div>
    );
  }
  if (error || !team) {
    return (
      <div className="container page">
        <ErrorState message={error || "Couldn't load this team. Try again."} onRetry={load} />
        <Link href="/teams" className="btn-link">Back to teams</Link>
      </div>
    );
  }

  const isOwner = team.owner_id === user?.id;

  return (
    <div className="container page">
      <p style={{ marginBottom: '16px' }}><Link href="/teams" className="btn-link">All teams</Link></p>
      <header style={{ marginBottom: '28px' }}>
        <h1>{team.name}</h1>
        {team.description && <p className="muted" style={{ marginTop: '4px' }}>{team.description}</p>}
        {team.crew_call_id && (
          <p style={{ marginTop: '8px', fontSize: '14px' }}><Link href={`/crewcalls/${team.crew_call_id}`}>See the crew call</Link></p>
        )}
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 320px) 1fr', gap: '40px' }} className="team-layout">
        <section aria-labelledby="crew-heading">
          <h2 id="crew-heading" style={{ marginBottom: '12px' }}>Crew ({team.members.length})</h2>
          {memberError && <p role="alert" className="field-error" style={{ marginBottom: '8px' }}>{memberError}</p>}
          {team.members.length === 0 ? (
            <EmptyState title="Nobody on this team yet." />
          ) : (
            <div className="row-list">
              {team.members.map((m) => (
                <div key={m.user_id} className="row" style={{ padding: '14px 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'baseline' }}>
                    <Link href={`/profile/${m.user_id}`}>{m.full_name}</Link>
                    <span className="tag">{m.role}</span>
                  </div>
                  <p className="meta" style={{ marginTop: '2px' }}>
                    {m.craft_name && <span>{m.craft_name}</span>}
                    <span className="rave-count">{m.total_raves ?? 0} Raves</span>
                  </p>
                  {isOwner && m.user_id !== team.owner_id && (
                    <button className="btn-link" style={{ marginTop: '6px', fontSize: '13px' }} onClick={() => setRemoving(m)} aria-label={`Remove ${m.full_name} from the team`}>
                      Remove from team
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="chat-heading" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <h2 id="chat-heading" style={{ marginBottom: '12px' }}>Team chat</h2>
          <div style={{ maxHeight: '55vh', overflowY: 'auto', paddingBottom: '12px' }} aria-live="polite">
            {messages.length === 0 ? (
              <EmptyState title="No messages yet." help="Post the call time, the location and who is bringing what." />
            ) : (
              messages.map((msg) => {
                const system = msg.message_type === 'system' || !msg.sender_id;
                const mine = msg.sender_id === user?.id;
                if (system) {
                  return <p key={msg.id} className="muted" style={{ fontSize: '13px', textAlign: 'center', margin: '12px 0' }}>{msg.message_text}</p>;
                }
                return (
                  <div key={msg.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: '8px' }}>
                    <div className={`chat-bubble ${mine ? 'mine' : ''}`}>
                      {!mine && <p style={{ fontSize: '12px', fontWeight: 600, marginBottom: '2px' }}>{msg.sender_name}</p>}
                      <p style={{ fontSize: '14px', whiteSpace: 'pre-wrap' }}>{msg.message_text}</p>
                      <p style={{ fontSize: '11px', opacity: 0.7, marginTop: '4px' }}>
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>
          <form onSubmit={send} style={{ display: 'flex', gap: '12px' }}>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a message to the crew"
              aria-label="Message to the team"
              autoComplete="off"
              maxLength={4000}
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn-primary" disabled={!draft.trim() || sending}>{sending ? 'Sending' : 'Send'}</button>
          </form>
          {sendError && <p role="alert" className="field-error">{sendError}</p>}
        </section>
      </div>

      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.full_name}?`}
          body="They lose access to the team chat. You can add them back later."
          confirmLabel="Remove"
          danger
          busy={removeBusy}
          onConfirm={removeMember}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
